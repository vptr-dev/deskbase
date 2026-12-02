const assert = require('node:assert/strict')
const Module = require('node:module')
const esbuild = require('esbuild')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

async function test() {
  global.window = { addEventListener() {}, removeEventListener() {} }
  global.document = { documentElement: { dataset: {} } }
  const built = await esbuild.build({
    stdin: { contents: [
      "export * from './src/shared/brightness'",
      "export { isStandaloneDesktopPanel } from './src/shared/page-panel-sources'",
      "export { BrightnessPanel } from './src/renderer/src/components/BrightnessPanel'"
    ].join('\n'), resolveDir: process.cwd() },
    bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic',
    loader: { '.css': 'empty' }, external: ['react', 'react/jsx-runtime', 'react-dom']
  })
  const entry = new Module('brightness-qa', module)
  entry.require = require
  entry._compile(built.outputFiles[0].text, 'brightness-qa.cjs')
  const { brightnessRequest, brightnessLooks, normalizeBrightnessConfig, isStandaloneDesktopPanel, BrightnessPanel } = entry.exports
  assert.deepEqual(brightnessRequest(['display:one', 'display:two', 'display:one'], 67.5), {ids:['display:one','display:two'],percent:68})
  assert.equal(brightnessRequest(['display:one'], -25).percent, 0)
  assert.equal(brightnessRequest(['display:one'], 160).percent, 100)
  assert.equal(brightnessRequest(['display:one'], Infinity), undefined)
  assert.equal(brightnessRequest(['invalid\nline'], 50), undefined)
  assert.equal(brightnessRequest([], 50), undefined)
  assert.equal(isStandaloneDesktopPanel('brightness'), true)

  const imported = {monitorIds:['display:two','display:two',3],look:'not-a-style',shape:'pill',mode:'group',names:false}
  normalizeBrightnessConfig(imported)
  assert.deepEqual(imported,{monitorIds:['display:two'],look:'slider',shape:'pill',mode:'group',names:false})

  for (const look of brightnessLooks) {
    const html = renderToStaticMarkup(React.createElement(BrightnessPanel,{ cfg:{look,shape:'pill'}, preview:true }))
    assert.ok(html.includes('data-look="' + look + '"'), look)
    assert.ok(html.includes('data-shape="pill"') && html.includes('Display 1') && html.includes('Display 2'))
    const controls = html.match(/<(?:button|input)\b[^>]*>/g) ?? []
    assert.ok(controls.length > 0 && controls.every(control => control.includes('disabled=""')))
  }
  const group = renderToStaticMarkup(React.createElement(BrightnessPanel,{ cfg:{mode:'group'}, preview:true }))
  assert.match(group, /Selected monitors.*Mixed/)
  assert.equal((group.match(/type="range"/g) ?? []).length,1)
  console.log('Brightness input validation, desktop catalog, saved settings, six layouts and grouped controls passed.')
}

test().catch(error => { console.error(error); process.exitCode = 1 })
