// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import { dishDatabase, ORG, USER, USER2 } from '../fixtures/dish-associations-database'

const helpeat = process.env.HELPEAT_E2E_ROOT
const migration = (root: string, file: string) => readFileSync(resolve(root, 'supabase/migrations', file), 'utf8')

it.skipIf(!helpeat)('applies both admin migrations in order against the same isolated database', async () => {
  const db = await dishDatabase()
  try {
    const home = (file: string) => migration('.', file)
    const he = (file: string) => migration(helpeat!, file)
    await db.exec(home('20261125141350_classify_saved_menus_with_ai.sql').replace(/select cron\.schedule\([\s\S]*?\$cron\$\);/, ''))
    for (const file of ['20261126023212_route_menu_dish_ai_v7.sql', '20261126151340_route_menu_dish_ai_v8.sql',
      '20261127070943_route_menu_dish_ai_v9.sql', '20261127094323_route_menu_dish_ai_v10.sql']) await db.exec(home(file))
    for (const [file, table] of [['20261028151639_google_place_price_jobs.sql', 'google_place_price_jobs'],
      ['20261028164404_google_place_practical_metadata.sql', 'google_place_profiles']]) {
      const sql = home(file)
      const start = sql.indexOf('create table private.' + table + '(')
      await db.exec(sql.slice(start, sql.indexOf('\n);', start) + 3))
    }
    await db.exec(home('20261128082837_name_based_restaurant_specialty.sql'))
    await db.exec(home('20261128082838_ai_specialty_choice.sql'))
    await db.exec(`
      create table auth.users(id uuid primary key);
      insert into auth.users values ('${USER}'), ('${USER2}');
      create table auth.identities(user_id uuid references auth.users(id), provider text);
      create function auth.jwt() returns jsonb language sql stable as
        $$select current_setting('request.jwt.claims', true)::jsonb$$;
      create table private.dish_images(dish_id uuid, image_url text, image_source text, image_storage_path text);
      create table public.restaurant_recommendation_sheets(
        establishment_id uuid, organization_id uuid, global_score numeric, stale boolean, report_generated_at timestamptz, language text);
    `)
    for (const file of ['20261124082946_helpeat_journal_and_habits.sql', '20261125014237_helpeat_home_catalog.sql',
      '20261125051559_helpeat_street_food_catalog.sql', '20261127005140_helpeat_live_home_catalog.sql',
      '20261127132027_helpeat_main_dish_images.sql', '20261128080836_helpeat_resolve_zone_from_saved_address.sql',
      '20261128082830_helpeat_name_specialty_candidates.sql', '20261127020246_helpeat_daily_ai.sql',
      '20261129005603_helpeat_public_release.sql', '20261130004606_helpeat_recommendation_statistics.sql']) {
      await db.exec(he(file))
    }
    await db.exec(home('20261130004607_home_reviews_admin_dashboard.sql'))

    const venue = crypto.randomUUID()
    await db.query("insert into public.establishments(id,name,organization_id,place_id) values($1,'Quán du port',$2,'ChIJAdminSharedSchema')", [venue, ORG])
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [USER])
    await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ sub: USER })])
    await db.exec('set role authenticated')
    const snapshot = () => db.query("select public.home_reviews_admin_snapshot('restaurants') value")
    const statistics = () => db.query("select public.home_reviews_dish_statistics(current_date,current_date) value")
    await expect(snapshot()).rejects.toThrow('ADMIN_REQUIRED')
    await expect(statistics()).rejects.toThrow('ADMIN_REQUIRED')
    await db.exec('reset role')
    await db.query('insert into private.home_reviews_platform_admins(user_id) values($1)', [USER])
    await db.exec('set role authenticated')
    expect((await snapshot()).rows[0]).toMatchObject({ value: { total: 1, rows: [{ id: venue }] } })
    expect((await statistics()).rows[0]).toMatchObject({ value: { offered: 0, since: null, periodObserved: false } })
    await expect(db.query('select public.helpeat_catalog()')).rejects.toThrow('HELPEAT_CATALOG_AUTH_REQUIRED')
    await expect(db.query('select * from private.helpeat_recommendation_views')).rejects.toThrow('permission denied')
  } finally {
    await db.close()
  }
}, 30_000)
