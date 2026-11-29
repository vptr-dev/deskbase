import { api, isDesktop } from './api'
import { create } from 'zustand'

type Request = { title: string; message: string; action: string; confirm: () => void; danger?: boolean }

export const useConfirmation = create<{ request: Request | null }>(() => ({ request: null }))

export function confirmAction(request: Request): void {
  if (useConfirmation.getState().request) return
  useConfirmation.setState({ request })
  if (isDesktop && !document.hasFocus()) void api.showMain().catch(() => {})
}
