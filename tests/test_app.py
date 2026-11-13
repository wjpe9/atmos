"""Pruebas de interfaz de Atmos con respuestas de API simuladas (sin Internet).
Para ejecutar: python tests/test_app.py, con Playwright y Chromium instalados.
"""
import asyncio, json, re, os
from datetime import datetime, timedelta
from pathlib import Path
from playwright.async_api import async_playwright

BASE=Path(__file__).resolve().parents[1]
SHOTS=BASE/'tests'/'screenshots'
SHOTS.mkdir(exist_ok=True)
CURR=datetime(2026,11,11,22,0)
HTML=re.sub(r'<script src="js/app.js" defer></script>|<link rel="stylesheet" href="css/styles.css">','', (BASE/'index.html').read_text())
CSS=(BASE/'css/styles.css').read_text()
JS=(BASE/'js/app.js').read_text()

def fake_data():
 base=CURR.replace(hour=0,minute=0)
 hours=[base+timedelta(hours=i) for i in range(7*24)]
 dates=[base+timedelta(days=i) for i in range(7)]
 return {
  'current':{'time':CURR.strftime('%Y-%m-%dT%H:%M'),'temperature_2m':17.4,'relative_humidity_2m':62,'apparent_temperature':15.3,'wind_speed_10m':11.5,'weather_code':2,'is_day':0},
  'hourly':{'time':[d.strftime('%Y-%m-%dT%H:%M') for d in hours],'temperature_2m':[12+i%15/2 for i in range(168)],'precipitation_probability':[i%5*10 for i in range(168)],'weather_code':[[0,1,2,3,45,51,61,71,95][i%9] for i in range(168)],'is_day':[1 if 6 <= h.hour < 18 else 0 for h in hours]},
  'daily':{'time':[d.strftime('%Y-%m-%d') for d in dates],'temperature_2m_max':[22+i for i in range(7)],'temperature_2m_min':[5+i for i in range(7)],'weather_code':[1,2,3,0,61,45,2],'precipitation_probability_max':[10,20,50,20,80,30,20]}
 }

async def load_page(context, prefs=None):
 page=await context.new_page()
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 await page.set_content(HTML,wait_until='domcontentloaded')
 await page.add_style_tag(content=CSS)
 # El test usa un mock de almacenamiento porque esta instancia Chromium bloquea
 # navegación incluso a localhost y file://, y about:blank no tiene localStorage.
 await page.evaluate('''({data,prefs}) => {
   window.__weatherCalls=0;
   const store=Object.assign({}, prefs || {});
   Object.defineProperty(window, 'localStorage', {configurable:true,value:{
     getItem:(key)=>Object.prototype.hasOwnProperty.call(store,key)?store[key]:null,
     setItem:(key,value)=>{store[key]=String(value)},
     removeItem:(key)=>{delete store[key]}
   }});
   window.__store=store;
   Object.defineProperty(window, 'isSecureContext', {configurable:true,value:true});
   Object.defineProperty(navigator, 'geolocation', {configurable:true,value:{
     getCurrentPosition:(success) => success({coords:{latitude:-12.05,longitude:-77.04}})
   }});
   window.fetch=async (url,opts={})=>{
     if(opts.signal?.aborted)throw new DOMException('Aborted','AbortError');
     let body;
     if(String(url).includes('geocoding')) {
       body={results:[
         {id:123,name:'Lima',admin1:'Lima',country:'Perú',country_code:'PE',latitude:-12.05,longitude:-77.04},
         {id:456,name:'Lima',admin1:'Montana',country:'Estados Unidos',country_code:'US',latitude:47.2,longitude:-109.2}
       ]};
     } else { window.__weatherCalls++; body=data; }
     return {ok:true,json:async()=>body};
   };
 }''',{'data':fake_data(),'prefs':prefs or {}})
 await page.add_script_tag(content=JS)
 await page.locator('#weatherView[aria-busy="false"]').wait_for()
 return page, errors

async def run():
 async with async_playwright() as p:
  browser=await p.chromium.launch(executable_path=(os.getenv('CHROMIUM_PATH') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None)),headless=True,args=['--no-sandbox'])
  context=await browser.new_context(viewport={'width':1440,'height':900},locale='es-PE')
  page,errors=await load_page(context)
  assert await page.locator('#cityTitle').inner_text()=='Cusco'
  assert await page.locator('#currentTemp').inner_text()=='17'
  assert await page.locator('.hourly-card').count()==24
  assert await page.locator('.daily-row').count()==5
  assert await page.locator('#precipitation').inner_text()=='20%'
  await page.screenshot(path=str(SHOTS/'preview-desktop.png'),full_page=True)
  print('Desktop: temperatura, 24 horas, 5 días, probabilidad de precipitación ✓')
  await page.locator('#unitF').click()
  assert await page.locator('#currentTemp').inner_text()=='63'
  assert await page.locator('#feelsLike').inner_text()=='60°'
  assert await page.evaluate('window.__weatherCalls')==1
  print('Celsius/Fahrenheit sin repetir peticiones API ✓')
  await page.locator('#favoriteButton').click()
  assert await page.locator('.favorite-chip').count()==1
  stored=await page.evaluate('window.__store')
  page2,errors2=await load_page(context,stored)
  assert await page2.locator('.favorite-chip').count()==1
  assert await page2.locator('#unitF').get_attribute('aria-pressed')=='true'
  print('Favoritos y unidades persistidos (mock de localStorage) ✓')
  await page2.locator('#cityInput').fill('Lima')
  await page2.locator('.result-item').first.wait_for()
  assert await page2.locator('.result-item').count()==2
  await page2.locator('.result-item').first.click()
  assert await page2.locator('#cityTitle').inner_text()=='Lima'
  assert 'Perú' in await page2.locator('#citySubtitle').inner_text()
  print('Búsqueda mundial con localidades homónimas ✓')
  stored2=await page2.evaluate('window.__store')
  page3,errors3=await load_page(context,stored2)
  assert await page3.locator('#cityTitle').inner_text()=='Lima'
  print('Última ciudad recordada ✓')
  await page3.locator('#locationBtn').click()
  await page3.locator('#weatherView[aria-busy="false"]').wait_for()
  assert await page3.locator('#cityTitle').inner_text()=='Mi ubicación'
  assert await page3.locator('#favoriteButton').is_disabled()
  print('Ubicación solicitada con coordenadas no guardadas ✓')
  await page3.evaluate("() => { window.fetch=async()=>{throw new Error('offline')}; return true; }")
  await page3.locator('#refreshBtn').click()
  await page3.locator('#notice:not([hidden])').wait_for()
  assert 'últimos datos' in await page3.locator('#notice').inner_text()
  print('Error de red: preserva el último pronóstico y muestra aviso ✓')
  mctx=await browser.new_context(viewport={'width':390,'height':844},locale='es-PE',is_mobile=True,has_touch=True)
  mobile,errors4=await load_page(mctx)
  await mobile.screenshot(path=str(SHOTS/'preview-mobile.png'),full_page=True)
  dimensions=await mobile.evaluate('({scroll:document.documentElement.scrollWidth,view:window.innerWidth})')
  assert dimensions['scroll']<=dimensions['view']+1,dimensions
  assert await mobile.locator('.hourly-card').count()==24
  print('Móvil: sin desbordamiento horizontal',dimensions,'✓')
  all_errors=errors+errors2+errors3+errors4
  assert not all_errors,all_errors
  print('Sin errores de JavaScript ✓')
  await browser.close()

asyncio.run(run())
