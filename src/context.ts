import {createContext, useContext} from 'react'
import type {Lab, Run, Protocol} from './model'

export type Page = 'dashboard' | 'runs' | 'run' | 'reports' | 'report' | 'design' | 'data' | 'settings'
export type Workspace = 'demo' | 'personal'
export interface LabContext {
  lab: Lab
  workspace: Workspace
  page: Page
  run?: Run
  go(page: Page, id?: string): void
  switchWorkspace(): void
  log(run: Run, date?: string): void
  chat(run?: Run): void
  finish(run: Run): void
  remove(run: Run): void
  exportRun(run: Run): void
  toast(text: string): void
  save(fn: (lab: Lab) => Lab): void
  start(protocol: Protocol): void
  confirm(title: string, body: string, action: string, onConfirm: () => void, danger?: boolean): void
}
export const Context = createContext<LabContext | null>(null)
export function useLab() {
  const context = useContext(Context)
  if (!context) throw new Error('No active lab.')
  return context
}
