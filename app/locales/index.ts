// app/locales/index.ts

import type { Resource } from 'i18next';
import en from './en/index';
import ko from './ko/index';
import ja from './ja/index';
import zh_Hant from './zh_Hant/index';
import pt_BR from './pt_BR/index';
const resources = { en, ko, ja, 'zh-Hant': zh_Hant, 'pt-BR': pt_BR } satisfies Resource;

export default resources;
