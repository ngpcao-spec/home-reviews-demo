// @vitest-environment node
import {readFileSync} from 'node:fs'
import {expect,it} from 'vitest'
import {dishDatabase,ORG,ORG2,USER,USER2} from '../fixtures/dish-associations-database'
import type {DishProfile} from '../../src/lib/restaurant-dishes'

it('edits only the illustration relation with the normal dish permissions and revision',async()=>{
 const db=await dishDatabase()
 try {
  await db.exec(readFileSync('supabase/migrations/20261213070612_dish_preparation_illustrations.sql','utf8'))
  const venue=crypto.randomUUID(),other=crypto.randomUUID()
  const as=(user:string)=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[user])
  await db.query("insert into establishments(id,name,organization_id,place_id) values($1,'Fixture',$2,'fixture1'),($3,'Other',$4,'fixture2')",[venue,ORG,other,ORG2])
  const read=async()=>(await db.query<{v:DishProfile}>('select public.read_restaurant_dishes($1) v',[venue])).rows[0].v
  const edit=async(revision:number,action:string,dish:string|null,name:string|null,parent:string|null)=>
   (await db.query<{v:DishProfile}>('select public.edit_restaurant_dishes($1,$2,$3,$4,$5,$6) v',[venue,revision,action,dish,name,parent])).rows[0].v
  await as(USER)
  const added=await edit(0,'add',null,'Hủ Tiếu Khô Fixture',null)
  const base=added.associations[0].id
  const variant=await edit(added.revision,'add',null,'Hủ Tiếu Khô Sốt Cay Fixture',base)
  const active=variant.associations.find(dish=>dish.id!==base)!
  expect(active.illustration).toEqual({status:'review'})
  await expect(edit(variant.revision,'image_reference',active.id,null,active.id)).rejects.toThrow('DISH_INVALID_IMAGE_REFERENCE')
  const saved=await edit(variant.revision,'image_reference',active.id,null,base)
  expect(saved.associations.find(dish=>dish.id===active.id)).toEqual({
   ...active,illustration:{status:'shared',referenceId:base,referenceName:added.associations[0].name},
  })
  await expect(edit(variant.revision,'image_reference',active.id,null,null)).rejects.toThrow('DISH_CONFLICT')
  const independent=await edit(saved.revision,'image_reference',active.id,null,null)
  expect(independent.associations.find(dish=>dish.id===active.id)?.illustration).toEqual({status:'independent'})
  await db.query(`insert into private.dish_illustration_references(scope,dish_id,reference_id,origin)
    values(private.dish_scope($1),$2,$3,'reviewed') on conflict do nothing`,[venue,active.id,base])
  expect(await read()).toEqual(independent)
  await as(USER2)
  await expect(read()).rejects.toThrow('DISH_FORBIDDEN')
  await expect(edit(independent.revision,'image_reference',active.id,null,base)).rejects.toThrow('DISH_FORBIDDEN')
 } finally { await db.close() }
},30000)
