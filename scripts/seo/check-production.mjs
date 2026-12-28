import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import puppeteer from 'puppeteer-core';
const base=process.env.SITE_URL||'https://komaki-kadoya.com';
const output=process.env.CHECK_OUTPUT||'/tmp/kadoya-production-check.json';
const newsPosts=JSON.parse(fs.readFileSync('data/news.json','utf8'));
const newsPages=['news/index.html',...newsPosts.map(p=>'news/'+p.slug+'/index.html')];
const newsRoutes=newsPages.map(file=>'/'+file.replace(/index\.html$/,''));
const menuSheets=['Teishoku','Miso','Kishimen','Donburi','Miniset','Ippin'].map(name=>'images/grand-menu-20270104/'+name+'.webp');
const paths=['images/dessert-menu.webp',...menuSheets,'news-pages.css',...newsPages,'index.html','style-base.css','style.css','script-base.js','script.js','media-loading.js','news.css','news.js','images/optimized/asa-noren-weave.webp','images/optimized/kurotake-noren-rail.webp','images/optimized/shiratama-ice-news.webp','images/optimized/2027-new-year-gozen-photo.webp','images/optimized/kadoya-logo-lossless.webp',...['kishimen','morning','misonikomi','teishoku','misokatsu','dengaku'].map(p=>p+'/index.html')];
const homepage=fs.readFileSync('index.html','utf8');
if(!homepage.includes('<h3>リッチ抹茶フラッペ</h3><p class="dish-price">680円</p>')||!homepage.includes('白玉アイス2種のみ、2027年1月4日から')||!homepage.includes('images/dessert-menu.webp'))throw new Error('Dessert price or launch notice missing');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const result={checkedAt:new Date().toISOString(),sourceCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),base,files:[],layouts:[],status:'failed'};
let browser;
try {
  // Wait for the independently managed Cloudflare deployment; never report stale assets as success.
  for(let attempt=0;attempt<20;attempt++) {
    result.files=await Promise.all(paths.map(async file=>{
      const route=file==='index.html'?'/':'/'+file.replace(/\/index.html$/,'/');
      try {
        const response=await fetch(new URL(route,base),{signal:AbortSignal.timeout(20000),cache:'no-store'});
        return {file,status:response.status,matches:response.ok&&hash(Buffer.from(await response.arrayBuffer()))===hash(fs.readFileSync(file))};
      } catch(error) {return {file,matches:false,error:error.message};}
    }));
    if(result.files.every(f=>f.matches))break;
    if(attempt===19)throw new Error('Published files do not match the checked-out source.');
    await new Promise(r=>setTimeout(r,30000));
  }
  const executablePath=['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium-browser','/usr/bin/chromium'].find(p=>fs.existsSync(p));
  browser=await puppeteer.launch({executablePath,headless:true,args:['--no-sandbox']});
  for(const width of [375,1280]) {
    const page=await browser.newPage();await page.setViewport({width,height:900,deviceScaleFactor:1});
    for(const route of ['/','/teishoku/','/kishimen/','/morning/','/misonikomi/','/misokatsu/','/dengaku/',...newsRoutes]) {
      const response=await page.goto(new URL(route,base).href,{waitUntil:'networkidle0'});
      if(!response.ok())throw new Error(`HTTP ${response.status()} ${route}`);
      const state=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth+1,brokenImages:[...document.images].filter(i=>i.complete&&!i.naturalWidth).map(i=>i.src),phone:[...document.querySelectorAll('a[href^="tel:"]')].map(a=>a.getAttribute('href'))}));
      if(newsRoutes.includes(route)&&!(await page.$eval('.news-page-header img',img=>img.getBoundingClientRect().width<=141)))throw new Error('News page styling failed: '+route);
      if(state.overflow||state.brokenImages.length||!state.phone.includes('tel:0568722127'))throw new Error(`Layout failed: ${width} ${route} ${JSON.stringify(state)}`);
      if(route==='/') {
        await page.click('.grand-menu-sheets summary');
        const menuState=await page.evaluate(()=>({links:document.querySelectorAll('.grand-menu-sheets a').length,open:document.querySelector('.grand-menu-sheets').open,notice:document.querySelector('.grand-menu-notice').textContent,overflow:document.documentElement.scrollWidth>innerWidth+1}));
        if(menuState.links!==6||!menuState.open||menuState.overflow||!menuState.notice.includes('2027年1月4日'))throw new Error('Grand menu notice/sheets failed: '+JSON.stringify(menuState));
        await page.click('.grand-menu-sheets summary');
        // Warm curtains stay on the homepage; details and archive use independent pages.
        const news = await page.evaluate(() => {
          const t=document.querySelector('#news-track');
          const section=document.querySelector('#news').getBoundingClientRect();
          const rail=document.querySelector('.news-rail').getBoundingClientRect();
          return {railFullWidth:Math.abs(rail.left-section.left)<2&&Math.abs(rail.right-section.right)<2,count:t.querySelectorAll('.news-panel:not([hidden])').length,scrollable:t.scrollWidth>t.clientWidth+2,overflow:document.querySelector('#news').getBoundingClientRect().width>innerWidth+1,inlineDetails:!!document.querySelector('#news-list')};
        });
        if(news.overflow||news.count>6||news.inlineDetails||(news.count>0&&!news.railFullWidth))throw new Error('News layout failed: '+JSON.stringify(news));
        if(width===375&&news.count>1){
          if(!news.scrollable)throw new Error('News carousel is not scrollable on mobile');
          await page.click('.news-next');
          console.log('Waiting at source check',new Error().stack.split('\n')[1]); await page.waitForFunction(()=>document.querySelector('#news-track').scrollLeft>60);
          await page.click('.news-prev');
          console.log('Waiting at source check',new Error().stack.split('\n')[1]); await page.waitForFunction(()=>document.querySelector('#news-track').scrollLeft<2);
        }
        if(news.count){
          const articleHref=await page.$eval('.news-panel:not([hidden]) .news-fabric',a=>a.href);
          await Promise.all([page.waitForNavigation({waitUntil:'networkidle0'}),page.click('.news-panel:not([hidden]) .news-fabric')]);
          if(page.url()!==articleHref||!(await page.$('.news-page-article h1')))throw new Error('News card did not open its article');
          await Promise.all([page.waitForNavigation({waitUntil:'networkidle0'}),page.click('.news-page-actions a[href="/news/"]')]);
          if(!(await page.$('.archive-list')))throw new Error('News article return link failed');
          await page.goto(new URL('/',base).href,{waitUntil:'networkidle0'});
        }
        await Promise.all([page.waitForNavigation({waitUntil:'networkidle0'}),page.click('.news-list-link')]);
        if(page.url()!==new URL('/news/',base).href||!(await page.$('.archive-list')))throw new Error('News archive link failed');
        await page.goto(new URL('/',base).href,{waitUntil:'networkidle0'});
        const shortcut = '.opening-shortcuts a[href="#menu"]';
        await page.waitForSelector(shortcut,{hidden:true,timeout:5000});
        await page.evaluate(()=>{
          const opening=document.querySelector('.opening-new');
          const stage=opening.querySelector('.opening-stage');
          window.scrollTo({top:opening.offsetTop+(opening.offsetHeight-stage.offsetHeight)*.50,behavior:'instant'});
        });
        await page.waitForSelector(shortcut,{visible:true,timeout:5000});
        await page.click(shortcut);
        console.log('Waiting at source check',new Error().stack.split('\n')[1]); await page.waitForFunction(()=>Math.abs(document.querySelector('#menu').getBoundingClientRect().top)<250);
        for(const key of ['set','noodle','side','morning','season']) {
          await page.click(`[data-menu-tab="${key}"]`);
          console.log('Waiting at source check',new Error().stack.split('\n')[1]); await page.waitForFunction(key=>document.querySelector(`[data-menu-tab="${key}"]`).getAttribute('aria-selected')==='true'&&!document.querySelector(`[data-menu-panel="${key}"]`).hidden,{},key);
          if(key==='side') {
            await page.evaluate(()=>{const group=[...document.querySelectorAll('details.menu-group')].find(el=>el.querySelector('summary')?.textContent.includes('お飲み物・デザート'));if(!group.open)group.querySelector('summary').click();});
            await page.click('.dessert-menu-sheet summary');
            await page.$eval('.dessert-menu-sheet img',el=>el.scrollIntoView({block:'center',behavior:'instant'}));
            console.log('Waiting at source check',new Error().stack.split('\n')[1]); await page.waitForFunction(()=>document.querySelector('.dessert-menu-sheet img').naturalWidth>0);
            const dessert=await page.$eval('.dessert-menu-sheet',el=>({open:el.open,overflow:document.documentElement.scrollWidth>innerWidth+1,text:el.textContent}));
            if(!dessert.open||dessert.overflow||!dessert.text.includes('白玉アイス2種のみ1月4日'))throw new Error('Dessert menu display failed');
          }

        }
        await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
        await page.waitForSelector(shortcut,{hidden:true,timeout:5000});
      }
      result.layouts.push({route,width,...state});
    }
    await page.close();
  }
  const expiryPage=await browser.newPage();
  await expiryPage.evaluateOnNewDocument(()=>{Date.now=()=>new Date('2027-01-04T00:00:00+09:00').getTime();});
  await expiryPage.goto(new URL('/',base).href,{waitUntil:'networkidle0'});
  const expiredVisible=await expiryPage.evaluate(()=>[...document.querySelectorAll('[data-news-expires]')].some(el=>Date.parse(el.dataset.newsExpires)<=Date.now()&&!el.hidden));
  if(expiredVisible)throw new Error('Expired news is still visible on homepage');
  await expiryPage.goto(new URL('/news/',base).href,{waitUntil:'networkidle0'});
  if(!(await expiryPage.$('a[href="/news/2027-new-year-reservations/"]')))throw new Error('Historical article removed from archive');
  await expiryPage.goto(new URL('/news/2027-new-year-reservations/',base).href,{waitUntil:'networkidle0'});
  if(!(await expiryPage.$('.archived-notice:not([hidden])')))throw new Error('Expired article lacks archive notice');
  await expiryPage.close();
  result.status='passed';
} catch(error) {result.error=error.message;process.exitCode=1;}
finally {
  if(browser)await browser.close();fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result));
}
