import { t } from '../i18n';
import { useUI } from '../ui/uiStore';
import { checkForUpdate } from './pwa';

/** «Buscar actualización»: pide al service worker que compruebe; si hay versión nueva aparece el aviso. */
export function applyUpdateCheck() {
  useUI.getState().toast(t('pwa.upToDate'), 'info');
  void checkForUpdate();
}
