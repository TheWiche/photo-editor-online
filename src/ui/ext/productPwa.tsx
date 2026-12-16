import { useEffect, useState } from 'react';
import { useLang } from '../../i18n';
import { applyUpdate, promptInstall, usePwa } from '../../project/pwa';
import { Icon } from '../icons';
import { useUI } from '../uiStore';

/** Botón flotante «Instalar app» cuando el navegador ofrece instalar la PWA. */
export function InstallChip() {
  const { t } = useLang();
  const canInstall = usePwa((s) => s.canInstall);
  const dismissed = usePwa((s) => s.installDismissed);
  if (!canInstall || dismissed) return null;
  return (
    <div className="pr-install">
      <button type="button" className="btn btn-sm btn-primary" onClick={() => void promptInstall()} title={t('pwa.installHint')}>
        <Icon name="download" size={14} /> {t('pwa.install')}
      </button>
      <button type="button" className="icon-btn icon-btn-sm" aria-label={t('common.close')} onClick={() => usePwa.getState().set({ installDismissed: true })}><Icon name="x" size={14} /></button>
    </div>
  );
}

/** Aviso «Nueva versión disponible» + confirmación de que ya funciona sin conexión. */
export function UpdateBanner() {
  const { t } = useLang();
  const ready = usePwa((s) => s.updateReady);
  const offline = usePwa((s) => s.offlineReady);
  const [hidden, setHidden] = useState(false);
  useEffect(() => { if (offline) useUI.getState().toast(t('pwa.offlineReady'), 'success'); }, [offline, t]);
  if (!ready || hidden) return null;
  return (
    <div className="pr-banner pr-banner-update" role="status">
      <Icon name="sparkles" size={18} />
      <div className="pr-banner-text"><strong>{t('pwa.update.title')}</strong><span>{t('pwa.update.body')}</span></div>
      <button type="button" className="btn btn-sm btn-primary" onClick={applyUpdate}>{t('pwa.update.action')}</button>
      <button type="button" className="btn btn-sm" onClick={() => setHidden(true)}>{t('pwa.update.later')}</button>
    </div>
  );
}
