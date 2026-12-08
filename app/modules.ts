// Módulos opcionais do Portal (regras puras, testadas): o administrador liga e desliga em Administração → Módulos.
// Sem nada gravado vale "tudo ligado", para quem já usava o Portal não perder nada; a instalação nova grava
// tudo desligado ao criar o primeiro administrador.

export type Modules = { copa: boolean; maintenance: boolean };

export const ALL_MODULES: Modules = { copa: true, maintenance: true };
export const NEW_INSTALL_MODULES: Modules = { copa: false, maintenance: false };
export const MODULE_OFF_MESSAGE = "Este módulo está desligado neste Portal. Um administrador pode ligar em Administração → Módulos.";

export function parseModules(value: string | null | undefined): Modules {
  if (!value) return ALL_MODULES;
  try {
    const data = JSON.parse(value) as Partial<Record<keyof Modules, unknown>>;
    return { copa: data?.copa !== false, maintenance: data?.maintenance !== false };
  } catch {
    return ALL_MODULES;
  }
}
