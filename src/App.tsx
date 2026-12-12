import { useCallback, useEffect, useState } from 'react';
import {
  createDefaultDocumentName,
  generateId,
  type FilterType,
  type PageSettings,
  type QuadCorners,
  type ScanDocument,
  type ScannedPage,
} from './types';
import {
  deleteDocument as deleteDocFromDb,
  getAllDocuments,
  saveDocument as saveDocToDb,
} from './lib/db';
import {
  applyPerspectiveTransform,
  createRotatedCanvas,
  loadImageFromBlob,
  renderPageFromOriginal,
  rotateCorners,
} from './lib/imageProcessing';
import { HomeView } from './components/HomeView';
import { CameraModal } from './components/CameraModal';
import { CropEditor } from './components/CropEditor';
import { FilterEditor } from './components/FilterEditor';
import { DocumentView } from './components/DocumentView';
import { ExportModal } from './components/ExportModal';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type EditorWorkflow =
  | {
      kind: 'crop';
      targetDocId: string | null;
      editPageIndex: number | null;
      queue: Blob[];
      queueIndex: number;
      accumulatedPages: ScannedPage[];
      initialCorners?: QuadCorners;
      initialRotation?: number;
      initialFilter?: FilterType;
      initialBrightness?: number;
      initialContrast?: number;
    }
  | {
      kind: 'filter';
      targetDocId: string | null;
      editPageIndex: number | null;
      queue: Blob[];
      queueIndex: number;
      accumulatedPages: ScannedPage[];
      originalBlob: Blob;
      corners: QuadCorners;
      rotation: number;
      warpedCanvas: HTMLCanvasElement;
      initialFilter?: FilterType;
      initialBrightness?: number;
      initialContrast?: number;
    };

export default function App() {
  const [documents, setDocuments] = useState<ScanDocument[]>([]);
  const [isLoadingDocs, setIsLoadingDocs] = useState(true);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [workflow, setWorkflow] = useState<EditorWorkflow | null>(null);
  const [exportDocId, setExportDocId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(
    null
  );

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  // Load persisted history from IndexedDB
  useEffect(() => {
    let active = true;
    getAllDocuments()
      .then((docs) => {
        if (active) {
          setDocuments(docs);
          setIsLoadingDocs(false);
        }
      })
      .catch((err) => {
        console.error(err);
        if (active) {
          setIsLoadingDocs(false);
          showToast('No se pudo cargar el historial local.');
        }
      });
    return () => {
      active = false;
    };
  }, [showToast]);

  // Listen for PWA installability
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
      showToast('Instalando DocScan en tu dispositivo...');
    }
  };

  const persistDocument = useCallback(async (doc: ScanDocument) => {
    await saveDocToDb(doc);
    setDocuments((prev) => {
      const exists = prev.some((d) => d.id === doc.id);
      const next = exists
        ? prev.map((d) => (d.id === doc.id ? doc : d))
        : [doc, ...prev];
      return [...next].sort((a, b) => b.updatedAt - a.updatedAt);
    });
  }, []);

  const activeDoc = documents.find((d) => d.id === activeDocId) ?? null;
  const exportDoc = documents.find((d) => d.id === exportDocId) ?? null;

  // Start crop workflow from one or more captured/imported Blobs
  const startScanQueue = (blobs: Blob[], targetDocId: string | null) => {
    if (blobs.length === 0) return;
    setCameraOpen(false);
    setWorkflow({
      kind: 'crop',
      targetDocId,
      editPageIndex: null,
      queue: blobs,
      queueIndex: 0,
      accumulatedPages: [],
    });
  };

  const handleCropConfirmed = ({
    corners,
    rotation,
    rotatedCanvas,
  }: {
    corners: QuadCorners;
    rotation: number;
    rotatedCanvas: HTMLCanvasElement;
  }) => {
    if (!workflow || workflow.kind !== 'crop') return;
    const originalBlob = workflow.queue[workflow.queueIndex];
    const warpedCanvas = applyPerspectiveTransform(rotatedCanvas, corners, 2000);

    setWorkflow({
      kind: 'filter',
      targetDocId: workflow.targetDocId,
      editPageIndex: workflow.editPageIndex,
      queue: workflow.queue,
      queueIndex: workflow.queueIndex,
      accumulatedPages: workflow.accumulatedPages,
      originalBlob,
      corners,
      rotation,
      warpedCanvas,
      initialFilter: workflow.initialFilter ?? 'magic',
      initialBrightness: workflow.initialBrightness ?? 0,
      initialContrast: workflow.initialContrast ?? 0,
    });
  };

  const handleFilterSaved = async (result: {
    filter: FilterType;
    brightness: number;
    contrast: number;
    processedBlob: Blob;
    thumbnailBlob: Blob;
    width: number;
    height: number;
  }) => {
    if (!workflow || workflow.kind !== 'filter') return;

    const settings: PageSettings = {
      corners: workflow.corners,
      rotation: workflow.rotation,
      filter: result.filter,
      brightness: result.brightness,
      contrast: result.contrast,
    };

    // Case A: Editing an existing page inside a document
    if (workflow.targetDocId !== null && workflow.editPageIndex !== null) {
      const existingDoc = documents.find((d) => d.id === workflow.targetDocId);
      if (existingDoc && existingDoc.pages[workflow.editPageIndex]) {
        const prevPage = existingDoc.pages[workflow.editPageIndex];
        const updatedPage: ScannedPage = {
          ...prevPage,
          processedBlob: result.processedBlob,
          thumbnailBlob: result.thumbnailBlob,
          width: result.width,
          height: result.height,
          settings,
        };
        const updatedPages = [...existingDoc.pages];
        updatedPages[workflow.editPageIndex] = updatedPage;

        const updatedDoc: ScanDocument = {
          ...existingDoc,
          pages: updatedPages,
          updatedAt: Date.now(),
        };
        await persistDocument(updatedDoc);
        setWorkflow(null);
        showToast('Página actualizada');
        return;
      }
    }

    // Case B: Adding new page(s) in queue
    const newPage: ScannedPage = {
      id: generateId(),
      originalBlob: workflow.originalBlob,
      processedBlob: result.processedBlob,
      thumbnailBlob: result.thumbnailBlob,
      width: result.width,
      height: result.height,
      settings,
      createdAt: Date.now(),
    };

    const nextAccumulated = [...workflow.accumulatedPages, newPage];
    const nextIndex = workflow.queueIndex + 1;

    if (nextIndex < workflow.queue.length) {
      // Advance to the next image in the multi-photo import queue
      setWorkflow({
        kind: 'crop',
        targetDocId: workflow.targetDocId,
        editPageIndex: null,
        queue: workflow.queue,
        queueIndex: nextIndex,
        accumulatedPages: nextAccumulated,
      });
      return;
    }

    // Commit all accumulated pages to target document (or create a brand-new document)
    const now = Date.now();
    if (workflow.targetDocId) {
      const existingDoc = documents.find((d) => d.id === workflow.targetDocId);
      if (existingDoc) {
        const updatedDoc: ScanDocument = {
          ...existingDoc,
          pages: [...existingDoc.pages, ...nextAccumulated],
          updatedAt: now,
        };
        await persistDocument(updatedDoc);
        setWorkflow(null);
        setActiveDocId(updatedDoc.id);
        showToast(
          nextAccumulated.length === 1
            ? 'Página agregada al documento'
            : `${nextAccumulated.length} páginas agregadas`
        );
        return;
      }
    }

    const newDoc: ScanDocument = {
      id: generateId(),
      name: createDefaultDocumentName(new Date(now)),
      createdAt: now,
      updatedAt: now,
      pages: nextAccumulated,
    };
    await persistDocument(newDoc);
    setWorkflow(null);
    setActiveDocId(newDoc.id);
    showToast('Documento guardado en historial');
  };

  const handleRenameDocument = async (docId: string, newName: string) => {
    const doc = documents.find((d) => d.id === docId);
    if (!doc) return;
    await persistDocument({ ...doc, name: newName, updatedAt: Date.now() });
  };

  const handleDeleteDocument = async (docId: string) => {
    await deleteDocFromDb(docId);
    setDocuments((prev) => prev.filter((d) => d.id !== docId));
    if (activeDocId === docId) setActiveDocId(null);
    if (exportDocId === docId) setExportDocId(null);
    showToast('Documento eliminado');
  };

  const handleDeletePage = async (docId: string, pageIndex: number) => {
    const doc = documents.find((d) => d.id === docId);
    if (!doc) return;
    if (doc.pages.length <= 1) {
      await handleDeleteDocument(docId);
      return;
    }
    const nextPages = doc.pages.filter((_, i) => i !== pageIndex);
    await persistDocument({ ...doc, pages: nextPages, updatedAt: Date.now() });
    showToast('Página eliminada');
  };

  const handleReorderPages = async (
    docId: string,
    fromIndex: number,
    toIndex: number
  ) => {
    const doc = documents.find((d) => d.id === docId);
    if (!doc) return;
    const nextPages = [...doc.pages];
    const [moved] = nextPages.splice(fromIndex, 1);
    if (!moved) return;
    nextPages.splice(toIndex, 0, moved);
    await persistDocument({ ...doc, pages: nextPages, updatedAt: Date.now() });
  };

  const handleEditPageCrop = (docId: string, pageIndex: number) => {
    const doc = documents.find((d) => d.id === docId);
    const page = doc?.pages[pageIndex];
    if (!doc || !page) return;

    setWorkflow({
      kind: 'crop',
      targetDocId: doc.id,
      editPageIndex: pageIndex,
      queue: [page.originalBlob],
      queueIndex: 0,
      accumulatedPages: [],
      initialCorners: page.settings.corners,
      initialRotation: page.settings.rotation,
      initialFilter: page.settings.filter,
      initialBrightness: page.settings.brightness,
      initialContrast: page.settings.contrast,
    });
  };

  const handleEditPageFilter = async (docId: string, pageIndex: number) => {
    const doc = documents.find((d) => d.id === docId);
    const page = doc?.pages[pageIndex];
    if (!doc || !page) return;

    try {
      const img = await loadImageFromBlob(page.originalBlob);
      const rotated = createRotatedCanvas(img, page.settings.rotation, 2200);
      const warpedCanvas = applyPerspectiveTransform(
        rotated,
        page.settings.corners,
        2000
      );

      setWorkflow({
        kind: 'filter',
        targetDocId: doc.id,
        editPageIndex: pageIndex,
        queue: [page.originalBlob],
        queueIndex: 0,
        accumulatedPages: [],
        originalBlob: page.originalBlob,
        corners: page.settings.corners,
        rotation: page.settings.rotation,
        warpedCanvas,
        initialFilter: page.settings.filter,
        initialBrightness: page.settings.brightness,
        initialContrast: page.settings.contrast,
      });
    } catch (err) {
      console.error(err);
      showToast('No se pudo abrir el editor de filtros.');
    }
  };

  const handleQuickRotatePage = async (docId: string, pageIndex: number) => {
    const doc = documents.find((d) => d.id === docId);
    const page = doc?.pages[pageIndex];
    if (!doc || !page) return;

    try {
      const nextSettings: PageSettings = {
        ...page.settings,
        rotation: (page.settings.rotation + 90) % 360,
        corners: rotateCorners(page.settings.corners, 'cw'),
      };
      const rendered = await renderPageFromOriginal(page.originalBlob, nextSettings);
      const updatedPages = [...doc.pages];
      updatedPages[pageIndex] = {
        ...page,
        ...rendered,
        settings: nextSettings,
      };
      await persistDocument({
        ...doc,
        pages: updatedPages,
        updatedAt: Date.now(),
      });
    } catch (err) {
      console.error(err);
      showToast('Error al rotar la página.');
    }
  };

  return (
    <div className="min-h-full">
      {activeDoc ? (
        <DocumentView
          document={activeDoc}
          onBack={() => setActiveDocId(null)}
          onRename={(name) => handleRenameDocument(activeDoc.id, name)}
          onAddFromCamera={() => setCameraOpen(true)}
          onAddFromGallery={(files) => startScanQueue(files, activeDoc.id)}
          onEditCrop={(idx) => handleEditPageCrop(activeDoc.id, idx)}
          onEditFilter={(idx) => handleEditPageFilter(activeDoc.id, idx)}
          onQuickRotate={(idx) => handleQuickRotatePage(activeDoc.id, idx)}
          onDeletePage={(idx) => handleDeletePage(activeDoc.id, idx)}
          onReorderPages={(from, to) => handleReorderPages(activeDoc.id, from, to)}
          onOpenExport={() => setExportDocId(activeDoc.id)}
          onNotify={showToast}
        />
      ) : (
        <HomeView
          documents={documents}
          isLoading={isLoadingDocs}
          canInstallPwa={Boolean(installPrompt)}
          onInstallPwa={handleInstallPwa}
          onOpenCamera={() => setCameraOpen(true)}
          onImportFiles={(files) => startScanQueue(files, null)}
          onOpenDocument={(id) => setActiveDocId(id)}
          onExportDocument={(id) => setExportDocId(id)}
          onDeleteDocument={handleDeleteDocument}
        />
      )}

      {/* Fullscreen Camera Capture */}
      {cameraOpen && (
        <CameraModal
          pageCountHint={activeDoc?.pages.length ?? 0}
          onCapture={(blob) => startScanQueue([blob], activeDocId)}
          onImportFiles={(files) => startScanQueue(files, activeDocId)}
          onClose={() => setCameraOpen(false)}
        />
      )}

      {/* Immediate Crop & Perspective Screen */}
      {workflow?.kind === 'crop' && (
        <CropEditor
          key={`${workflow.queueIndex}-${workflow.editPageIndex ?? 'new'}`}
          originalBlob={workflow.queue[workflow.queueIndex]}
          initialCorners={workflow.initialCorners}
          initialRotation={workflow.initialRotation}
          queueInfo={{
            current: workflow.queueIndex + 1,
            total: workflow.queue.length,
          }}
          onCancel={() => setWorkflow(null)}
          onConfirm={handleCropConfirmed}
        />
      )}

      {/* CamScanner-Style Filter & Tone Screen */}
      {workflow?.kind === 'filter' && (
        <FilterEditor
          warpedCanvas={workflow.warpedCanvas}
          initialFilter={workflow.initialFilter}
          initialBrightness={workflow.initialBrightness}
          initialContrast={workflow.initialContrast}
          queueInfo={{
            current: workflow.queueIndex + 1,
            total: workflow.queue.length,
          }}
          onBack={() =>
            setWorkflow({
              kind: 'crop',
              targetDocId: workflow.targetDocId,
              editPageIndex: workflow.editPageIndex,
              queue: workflow.queue,
              queueIndex: workflow.queueIndex,
              accumulatedPages: workflow.accumulatedPages,
              initialCorners: workflow.corners,
              initialRotation: workflow.rotation,
              initialFilter: workflow.initialFilter,
              initialBrightness: workflow.initialBrightness,
              initialContrast: workflow.initialContrast,
            })
          }
          onSave={handleFilterSaved}
        />
      )}

      {/* Export PDF / JPG / Web Share Modal */}
      {exportDoc && (
        <ExportModal
          document={exportDoc}
          onRename={(name) => handleRenameDocument(exportDoc.id, name)}
          onClose={() => setExportDocId(null)}
          onNotify={showToast}
        />
      )}

      {/* Toast Feedback */}
      {toast && (
        <div className="pointer-events-none fixed inset-x-0 top-5 z-50 flex justify-center px-4">
          <div className="rounded-2xl bg-slate-900/95 px-4 py-2.5 text-sm font-medium text-white shadow-xl backdrop-blur-md">
            {toast}
          </div>
        </div>
      )}
    </div>
  );
}
