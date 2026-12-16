# Cómo migrar la UI a i18n

Infraestructura: `src/i18n/index.ts` (`t`, `tn`, `useLang`, `setLang`, `getLang`, `formatDate`, `timeAgo`), diccionarios `es.ts` (fuente de las claves) y `en.ts`.
El idioma se guarda en `localStorage` (`estudio-foto:lang`) y se aplica a `<html lang>`. Por defecto `es` hasta que toda la UI esté migrada.

## Pasos por componente
1. Añade las claves a `es.ts` (`'zona.accion': 'Texto'`) y su traducción a `en.ts` (tsc falla si falta alguna).
   Convención: `zona.elemento` en minúsculas (`layers.add`, `toolbar.crop`, `adjust.brightness`).
2. En el componente: `const { t, tn } = useLang();` (así se re-renderiza al cambiar de idioma) y sustituye el literal por `t('layers.add')`.
   Interpolación: `t('save.done', { name })` con `{name}` en el texto. Plurales: claves `x_one` / `x_other` y `tn('x', n)`.
3. Fuera de React (stores, toasts, `confirm`): `import { t } from '../i18n'` y llama a `t(...)` en el momento de mostrar el texto, nunca en el nivel de módulo.
4. Atributos (`aria-label`, `title`, `placeholder`), toasts, `confirm()` y etiquetas de historial también se traducen.

## Casos especiales
- **Menús y pestañas por extensión** (`UiExtension`): usa getters (`get label() { return t('menu.x'); }`) y `items: () => [...]`. `TopBar` los lee en cada render;
  al cambiar de idioma `product.tsx` fuerza ese re-render con `useUI.setState({})`. Las etiquetas de **pestañas** (`TABS` en `RightPanel.tsx`) se calculan una sola vez
  al cargar el módulo: al migrar `RightPanel`, derívalas dentro del componente para que cambien en caliente.
- **Etiquetas del historial** (`label` en `record()` / `UpdateOpts.label`): hoy son literales en español guardados en el estado. Para traducirlos, guarda una clave
  (`label: 'history.moveLayer'`) y tradúcela al pintar (`t(label as DictKey)`), o deja el literal mientras tanto.
- **Datos estáticos** (`SHORTCUTS`, `PRESETS`, `TOOL_OPTIONS`…): conviértelos en funciones (`shortcuts()`) o guarda claves y traduce al renderizar.
- **Manifest y `index.html`**: no se pueden traducir en caliente (los atajos del manifest quedan en español).
- Fechas y tiempos relativos: `formatDate()` y `timeAgo()` ya usan el idioma activo.
