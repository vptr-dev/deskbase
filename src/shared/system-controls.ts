export const systemSettings = {
  display: 'Display', nightlight: 'Night light', sound: 'Sound', mixer: 'Volume mixer', wifi: 'Wi-Fi',
  networks: 'Saved networks', airplane: 'Airplane mode', bluetooth: 'Bluetooth', hotspot: 'Mobile hotspot',
  vpn: 'VPN', ethernet: 'Ethernet', accessibility: 'Accessibility', text: 'Text size', magnifier: 'Magnifier',
  filters: 'Colour filters', contrast: 'Contrast themes', effects: 'Visual effects', narrator: 'Narrator',
  captions: 'Captions', hearing: 'Hearing devices', mono: 'Audio accessibility', keyboard: 'Keyboard accessibility',
  pointer: 'Mouse pointer and touch', mouse: 'Mouse accessibility', cursor: 'Text cursor', speech: 'Speech', eye: 'Eye control'
} as const
export type SystemSetting = keyof typeof systemSettings
export type AudioDirection = 'output' | 'input'
export interface AudioLevel { percent: number; muted: boolean }
export interface WifiState { available: boolean; status: string; name?: string; adapter?:string; ip?:string; link?:number; received?:number; sent?:number }
export const systemPanelTypes = ['brightness','volume','wifi','accessibility'] as const
export const isSystemPanel = (type: string): boolean => systemPanelTypes.some(panel => panel===type)
