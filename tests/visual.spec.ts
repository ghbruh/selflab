import {expect, test, type Page} from '@playwright/test'

const bounds = async(page:Page)=>{
  await page.evaluate(()=>document.fonts.ready)
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)
  expect(overflow, 'No horizontal page scroll at '+page.viewportSize()?.width+'px').toBeLessThanOrEqual(1)
}
async function shot(page:Page,name:string) {
  if (process.env.SELFLAB_SNAPSHOTS) await page.screenshot({path:process.env.SELFLAB_SNAPSHOTS+'/'+name+'-'+page.viewportSize()?.width+'.png',fullPage:true})
}

async function compactWidths(page:Page,name:string) {
  const initial=page.viewportSize()
  if(!initial||initial.width<1000) return
  for(const width of [980,768,390,320]){
    await page.setViewportSize({width,height:844})
    await bounds(page)
    await shot(page,name)
  }
  await page.setViewportSize(initial)
}

test('Dashboard, keyboard accessible data trend, check-ins and schedule',async ({page})=>{
  const errors:string[]=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto('/')
  await expect(page.getByRole('heading',{name:'Lab overview'})).toBeVisible()
  await bounds(page)
  await shot(page,'overview')
  await expect(page.getByRole('button',{name:'Log Caffeine & sleep'})).toBeVisible()
  await page.getByRole('button',{name:'Record sleep duration for yesterday'}).click()
  const dialog=page.getByRole('dialog')
  await expect(dialog.getByText('Day 11 / 28')).toBeVisible()
  await expect(dialog.getByLabel('Sleep duration',{exact:true})).toBeVisible()
  await dialog.getByRole('button',{name:'Cancel'}).click()
  const plot=page.getByRole('slider')
  await expect(plot).toHaveAttribute('aria-valuemax','14')
  await plot.press('ArrowLeft')
  await expect(plot).toHaveAttribute('aria-valuenow','13')
  await page.getByRole('button',{name:'7D',exact:true}).click()
  await expect(plot).toHaveAttribute('aria-valuemax','7')
  await page.getByRole('button',{name:'Show data table'}).click()
  await expect(page.locator('tbody tr')).toHaveCount(7)
  await page.getByRole('button',{name:'Show chart'}).click()
  await page.getByRole('combobox',{name:'Marker'}).selectOption({index:1})
  await expect(plot).toBeVisible()
  await page.getByRole('combobox',{name:'Marker'}).selectOption({value:'r/coffee'})
  await expect(page.getByRole('slider',{name:'Sleep duration history'})).toBeVisible()
  await page.getByRole('button',{name:'View experiment Caffeine & sleep'}).click()
  await expect(page.getByRole('heading',{name:'Schedule'})).toBeVisible()
  await bounds(page)
  await shot(page,'run')
  await compactWidths(page,'run')
  await page.getByRole('button',{name:'Next days'}).click()
  await expect(page.getByRole('button',{name:'Previous days'})).toBeEnabled()
  await page.getByRole('button',{name:'Previous days'}).click()
  await page.locator('.sl-day.has-issue').first().click()
  await expect(page.getByText('Protocol deviation',{exact:true})).toBeVisible()
  await page.getByRole('button',{name:'View preliminary report'}).click()
  await expect(page.getByRole('heading',{name:'Hypothesis test'})).toBeVisible()
  await expect(page.getByText('Pending',{exact:true})).toBeVisible()
  await bounds(page)
  expect(errors).toEqual([])
})

test('Reports, filters, workspace selection and small screens',async({page},info)=>{
  await page.goto('/')
  const nav=page.getByRole('navigation',{name:'Main'})
  await nav.getByRole('button',{name:'Reports'}).click()
  await page.getByRole('button',{name:'View report for Walking & sleep'}).click()
  await expect(page.getByRole('heading',{name:'Adherence check'})).toBeVisible()
  await bounds(page)
  await shot(page,'report')
  await compactWidths(page,'report')
  await nav.getByRole('button',{name:'Experiments'}).click()
  await page.getByRole('button',{name:/Completed 1/}).click()
  await expect(page.locator('.sl-run-card')).toHaveCount(1)
  await nav.getByRole('button',{name:'Overview'}).click()
  if(info.project.name==='desktop') {
    for(const width of [1024,768,740,390,360,320]){
      await page.setViewportSize({width,height:844})
      await bounds(page)
      await shot(page,'overview')
    }
  }
  await page.getByRole('button',{name:'Demo lab',exact:true}).click()
  await page.getByRole('button',{name:/My lab/}).click()
  await expect(page.getByRole('heading',{name:'Start a personal experiment'})).toBeVisible()
  await bounds(page)
  await page.getByRole('button',{name:'My lab',exact:true}).click()
  await page.getByRole('button',{name:/Demo lab.*simulated/i}).click()
  await expect(page.getByRole('button',{name:'View experiment Morning light'})).toBeVisible()
})
