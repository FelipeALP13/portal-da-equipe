"use client";

// Módulos ligados disponíveis nas telas. O servidor manda já carregado; a tela de ajuste atualiza na hora.
import { createContext, useContext, useMemo, useState } from "react";
import { ALL_MODULES, type Modules } from "./modules";

type State = { modules: Modules; setModules: (modules: Modules) => void };
const ModulesContext = createContext<State>({ modules: ALL_MODULES, setModules: () => undefined });

export function ModulesProvider({ initial, children }: { initial: Modules; children: React.ReactNode }) {
  const [modules, setModules] = useState(initial);
  const value = useMemo(() => ({ modules, setModules }), [modules]);
  return <ModulesContext.Provider value={value}>{children}</ModulesContext.Provider>;
}

export const useModules = () => useContext(ModulesContext);
