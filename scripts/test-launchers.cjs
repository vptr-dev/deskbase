const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const Module = require('node:module')
const { build } = require('esbuild')

async function test() {
  const bundle = await build({ entryPoints: ['src/main/launcher-catalog.ts'], platform: 'node', bundle: true, write: false })
  const entry = new Module('catalog-test', module)
  entry._compile(bundle.outputFiles[0].text, 'catalog-test.cjs')
  const { epicGames, epicPreviewGames, ubisoftGames, gameClients } = entry.exports
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'deskbase-launcher-'))
  try {
    const dir = path.join(root, 'Game')
    await fs.mkdir(dir)
    const meta = { installationId:'snapshot', artifactId:'Example', namespace:'store', itemId:'item', platform:'Windows', dir, complete:true, launchExecutable:'Play.exe' }
    const snapshots = [ { version:1 }, meta, { ...meta, installationId:'pending', artifactId:'other' },
      { ...meta, installationId:'pending', artifactId:'other', complete:false },
      { ...meta, installationId:'removed', dir:path.join(root, 'missing') },
      { ...meta, installationId:'invalid', artifactId:'foo?bar' } ]
    await fs.writeFile(path.join(root, 'installations.jsonl'), snapshots.map(s => JSON.stringify(s)).join('\n') + '\n{')
    await fs.mkdir(path.join(root, 'cache', 'prod'), { recursive:true })
    await fs.writeFile(path.join(root, 'cache', 'prod', 'catalog-cache.json'), JSON.stringify({items:{item:{item:{title:'Example Game'}}}}))
    await fs.writeFile(path.join(root, 'old.item'), JSON.stringify({ AppName:'Example', CatalogNamespace:'store', CatalogItemId:'item',
      InstallLocation:dir, LaunchExecutable:'Play.exe', DisplayName:'Example Game' }))
    const games = await epicPreviewGames(root)
    assert.deepEqual(games, await epicGames(root))
    assert.equal(games.length, 1)
    assert.equal(games[0].name, 'Example Game')
    assert.equal(games[0].launch.value, 'com.epicgames.launcher://apps/store%3Aitem%3AExample?action=launch&silent=true')
    const ubi = await ubisoftGames([{Id:'123', Path:dir}, {Id:'../5', Path:dir}, {Id:'8', Path:path.join(dir,'missing')}])
    assert.equal(ubi.length, 1)
    assert.equal(ubi[0].launch.value, 'uplay://launch/123')
    const clients = gameClients(['Ubisoft Connect','Epic Games Launcher','EA app Updater','Xbox','Editor'].map(Name=>({Name, AppID:Name})))
    assert.deepEqual(clients.map(c=>c.name), ['Ubisoft Connect','Epic Games Launcher','Xbox'])
    console.log('Epic journal, legacy manifests, Ubisoft games and Windows launcher filtering passed.')
  } finally {
    await fs.rm(root, { recursive:true, force:true })
  }
}
test().catch(error => {console.error(error); process.exitCode = 1})
