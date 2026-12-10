import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { commonCatalogBuilders, commonCatalogTriggers } from './helpeat-common-catalog-builders.mjs'

export function commonInstall(daily, load) {
  const normalize=sql=>sql.replaceAll('\r\n','\n')
  const withoutTransaction=(sql)=>{
    const statement=normalize(sql).replace(/^--[^\n]*\n/gm,'').trim()
    if(!/^begin;[\s\S]+commit;$/i.test(statement)) throw Error('Catalogue installation needs explicit transaction boundaries')
    return normalize(sql).replace(/^begin;$/im,'').replace(/^commit;$/im,'')
  }
  const original=normalize(daily)
  const outing=normalize(load('./sql/helpeat-outing-projection.sql'))
  return [
    'begin;\nset local lock_timeout=\'3s\';',
    commonCatalogBuilders(original,outing),
    withoutTransaction(load('./sql/helpeat-common-catalog.sql')),
    commonCatalogTriggers(original,outing),
    withoutTransaction(load('./sql/helpeat-common-cutover.sql')),
    'commit;',
  ].join('\n')
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [daily,output]=process.argv.slice(2)
  if(!daily||!output) throw Error('Usage: node scripts/prepare-helpeat-common-install.mjs <Daily SQL reference> <new install SQL file>')
  const load=name=>readFileSync(new URL(name,import.meta.url),'utf8')
  writeFileSync(output,commonInstall(readFileSync(daily,'utf8'),load),{flag:'wx'})
}
