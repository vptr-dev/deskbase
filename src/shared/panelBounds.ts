export const MIN_PANEL_WIDTH = 48
export const MIN_PANEL_HEIGHT = 36

const minimums: Record<string, readonly [number, number]> = {
  tasks:[208,132], list:[208,132], reading:[208,132], checklist:[168,112],
  agenda:[180,132], calendar:[240,154], week:[240,112], deadlines:[184,136], events:[176,132],
  'mood-board':[244,168], 'custom-tracker':[200,148], database:[228,148],
  'screen-time':[160,104], 'word-definition':[148,94],
  chart:[160,124], dbchart:[176,128], progress:[96,80], sections:[152,128], table:[176,128],
  'game-launcher':[212,164], 'app-launcher':[204,148], launcher:[148,96],
  brightness:[144,100], volume:[132,112], wifi:[160,112], accessibility:[160,112],
  network:[136,96], system:[120,96], 'app-usage':[185,108], gpu:[160,112], timer:[88,76], focus:[152,106], stopwatch:[144,104], worldclock:[156,104]
}

export const panelMinimum = (type: string, workflow = false): readonly [number, number] =>
  workflow ? minimums['custom-tracker'] : Object.hasOwn(minimums,type) ? minimums[type] : [MIN_PANEL_WIDTH, MIN_PANEL_HEIGHT]
