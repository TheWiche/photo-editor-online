/**
 * Extensión de producto: proyectos y autoguardado, historial visual, comparador, privacidad (EXIF),
 * exportación avanzada, PWA e idioma. La lógica vive en src/project; aquí sólo se enchufa a la UI.
 */
import { useEffect } from 'react';
import { useEditor } from '../../core/store';
import { getLang, LANGS, setLang, t, useLang } from '../../i18n';
import { flushAutosave } from '../../project/autosave';
import { initProduct } from '../../project/init';
import { exportProjectFile, pickProjectFile, saveProject } from '../../project/projects';
import { applyUpdateCheck } from '../../project/pwaMenu';
import { usePwa, promptInstall } from '../../project/pwa';
import { productUI } from '../../project/state';
import type { ExtMenuItem, UiExtension } from '../extensions';
import { useUI } from '../uiStore';
import { AdvancedExportDialog } from './productExport';
import { CompareOverlay } from './productCompare';
import { HistoryPanel } from './productHistory';
import { PrivacyPanel } from './productPrivacy';
import { InstallChip, UpdateBanner } from './productPwa';
import { ProjectsDialog, RecoverBanner } from './productProjects';
import './product.css';

initProduct();

const hasDoc = () => !!useEditor.getState().doc;
const showTab = (id: string) => { const ui = useUI.getState(); ui.setRightTab(id); ui.setSheetOpen(true); };
const changeLang = (l: 'es' | 'en') => {
  setLang(l);
  useUI.setState({}); // fuerza que la barra superior vuelva a leer los textos de los menús
};

/** Atajos globales: «\» o Alt+B comparar; Ctrl+Mayús+S guardar proyecto. */
function ProductShortcuts() {
  useLang();
  useEffect(() => {
    const typing = (el: EventTarget | null) => {
      const e = el as HTMLElement | null;
      return !!e && (e.tagName === 'INPUT' || e.tagName === 'TEXTAREA' || e.tagName === 'SELECT' || e.isContentEditable);
    };
    const onKey = (e: KeyboardEvent) => {
      if (useUI.getState().tourOpen) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.shiftKey && e.code === 'KeyS') {
        e.preventDefault(); e.stopPropagation(); // evita que Ctrl+S abra el diálogo de exportar del editor
        if (hasDoc()) void saveProject();
        return;
      }
      if (typing(e.target) || mod) return;
      if ((e.code === 'Backslash' || e.key === '\\' || (e.altKey && e.code === 'KeyB')) && hasDoc() && !e.repeat) {
        e.preventDefault();
        productUI.toggleCompare();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  useEffect(() => {
    const h = () => { void flushAutosave(); };
    window.addEventListener('pagehide', h);
    return () => window.removeEventListener('pagehide', h);
  }, []);
  return null;
}

const langItems = (): ExtMenuItem[] => LANGS.map((l) => ({ label: `${getLang() === l.id ? '✓ ' : ''}${l.label}`, icon: 'help', onSelect: () => changeLang(l.id) }));

export default {
  tabs: [
    { id: 'history', get label() { return t('tab.history'); }, icon: 'undo', Component: HistoryPanel },
    { id: 'privacy', get label() { return t('tab.privacy'); }, icon: 'lock', Component: PrivacyPanel },
  ],
  menus: [
    {
      id: 'project', get label() { return t('menu.project'); }, icon: 'file',
      items: () => [
        { label: t('menu.saveProject'), icon: 'check', shortcut: 'Ctrl+Shift+S', onSelect: () => { void saveProject(); }, disabled: !hasDoc() },
        { label: t('menu.myProjects'), icon: 'layers', onSelect: productUI.openProjects },
        { label: t('menu.openFile'), icon: 'upload', onSelect: () => { void pickProjectFile(); } },
        { label: t('menu.saveFile'), icon: 'download', onSelect: () => { void exportProjectFile(); }, disabled: !hasDoc() },
        { label: t('menu.saveFileAs'), icon: 'download', onSelect: () => { void exportProjectFile({ saveAs: true }); }, disabled: !hasDoc() },
      ],
    },
    {
      id: 'export-plus', get label() { return t('menu.export'); }, icon: 'download',
      items: () => [
        { label: t('menu.advancedExport'), icon: 'download', onSelect: () => productUI.openExport(), disabled: !hasDoc() },
        { label: t('menu.exportPdf'), icon: 'file', onSelect: () => productUI.openExport('pdf'), disabled: !hasDoc() },
      ],
    },
    {
      id: 'more', get label() { return t('menu.more'); }, icon: 'menu',
      items: () => [
        { label: t('menu.compare'), icon: 'compare', shortcut: 'Alt+B', onSelect: () => productUI.toggleCompare(), disabled: !hasDoc() },
        { label: t('menu.history'), icon: 'undo', onSelect: () => showTab('history') },
        { label: t('menu.privacy'), icon: 'lock', onSelect: () => showTab('privacy') },
        { label: t('menu.install'), icon: 'download', onSelect: () => { void promptInstall(); }, disabled: !usePwa.getState().canInstall },
        { label: t('menu.checkUpdate'), icon: 'reset', onSelect: applyUpdateCheck },
        ...langItems(),
      ],
    },
  ],
  overlays: [ProjectsDialog, RecoverBanner, CompareOverlay, AdvancedExportDialog, InstallChip, UpdateBanner, ProductShortcuts],
} satisfies UiExtension;
