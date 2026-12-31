// Exercise the guide under a repository subpath, with no external traffic.
import assert from "node:assert/strict";
import {readFileSync, existsSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {extname, resolve} from "node:path";

const puppeteer = (await import(process.env.PUPPETEER_MODULE || "puppeteer")).default;
const root = resolve(fileURLToPath(new URL("../", import.meta.url)));
const base = "https://portal.invalid/academic-portal/";
const assets = {".html":"text/html", ".css":"text/css", ".js":"application/javascript",
  ".md":"text/markdown", ".jpg":"image/jpeg", ".svg":"image/svg+xml", ".webmanifest":"application/manifest+json"};
const browser = await puppeteer.launch({headless:true,pipe:true,executablePath:process.env.CHROME_BIN,
  args:["--disable-background-networking","--disable-sync","--host-resolver-rules=MAP * ~NOTFOUND"]});
const errors = [];
try {
  const p = await browser.newPage();
  await p.setRequestInterception(true);
  p.on("pageerror", e=>errors.push(e.message));
  p.on("request",r=>{
    if (!r.url().startsWith(base)) return r.abort();
    const path = resolve(root,decodeURIComponent(r.url().slice(base.length).split(/[?#]/)[0]));
    const type=assets[extname(path)];
    if (!path.startsWith(root+"/") || !type || !existsSync(path) || r.method()!=="GET") return r.abort();
    return r.respond({contentType:type+"; charset=utf-8",body:readFileSync(path)});
  });
  const goto = hash=>p.goto(base+"research.html"+hash);
  const visible = selector=>p.waitForSelector(selector,{visible:true,timeout:5000});
  const nav = key=>'.mentor-nav [href="#mentor-'+key+'"]';
  const move = async key=>{
    // A viewport resize can leave a visible link beneath the sticky header.
    // Scroll as a reader would, then check that the link really owns the hit.
    await p.$eval(nav(key),el=>el.scrollIntoView({block:"center",behavior:"instant"}));
    await p.waitForFunction(selector=>{
      const target = document.querySelector(selector);
      const box = target.getBoundingClientRect();
      return target.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));
    },{},nav(key));
    await p.click(nav(key));
    await visible("#mentor-"+key);
    assert.equal(await p.$$eval(".mentor-pages section:not([hidden])",list=>list.length),1);
    assert.equal(await p.$eval(nav(key),a=>a.getAttribute("aria-current")),"location");
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),key+" overflow");
  };
  const capture = async name=>{
    if (process.env.PORTAL_CAPTURE) {
      await p.evaluate(()=>document.querySelector("#mentorship").scrollIntoView({behavior:"instant"}));
      await p.screenshot({path:resolve(process.env.PORTAL_CAPTURE,name+".png")});
    }
  };
  await p.emulateMediaFeatures([{name:"prefers-reduced-motion",value:"reduce"}]);
  await p.setViewport({width:390,height:844,hasTouch:true});
  await goto("#mentor-reading");
  await visible("#mentor-reading");
  assert.equal(await p.$eval(nav("reading"),a=>a.getAttribute("aria-current")),"location");
  await p.tap("#mentor-reading .mentor-next");
  await visible("#mentor-templates");
  await p.tap("#mentor-templates .mentor-next");
  await visible("#mentor-contact");
  await goto("#mentorship");
  await visible("#mentor-projects");
  assert.equal(await p.$$eval(".entries .entry__title",a=>a.filter(link=>link.href.startsWith("https://doi.org/")).length),7);
  assert.equal(await p.$$eval("#threads .unit",a=>a.length),4);
  assert.equal(await p.$eval("#mentor-contact a[href^=mailto]",a=>new URL(a.href).pathname),"mohsin.dar@ddn.upes.ac.in");
  for (const width of [1366,768,390,320]) {
    await p.setViewport({width,height:900,hasTouch:false});
    for (const key of ["projects","example","reading","experiments","templates","contact"]) {
      await move(key);
      if (width===1366 && key==="projects") await capture("mentorship");
      if (width===320 && key==="example") await capture("mentorship-example");
    }
  }
  console.log("PASS publication archive, contact, 24 guide layouts and section links");
  await goto("#mentor-example");
  await visible("#mentor-example");
  for (let n=0;n<=10;n++) {
    const result=await p.$eval("#mentor-overlap",(input,n)=>{
      input.value=n;
      input.dispatchEvent(new Event("input"));
      return ["pixels","dice","mean","pooled"].map(key=>document.getElementById("mentor-"+key).textContent);
    },n);
    assert.deepEqual(result,[String(n),(n/10).toFixed(2),((.8+n/10)/2).toFixed(3),((80+n)/110).toFixed(3)]);
  }
  await p.focus("#mentor-overlap");
  await p.keyboard.press("ArrowLeft");
  assert.equal(await p.$eval("#mentor-pixels",e=>e.textContent),"9");
  await move("reading");
  await p.goBack();
  await visible("#mentor-example");
  await p.goForward();
  await visible("#mentor-reading");
  await p.click("#mentor-reading .mentor-next");
  await visible("#mentor-templates");
  console.log("PASS all Dice example values, keyboard input, deep links and browser history");
  const files=await p.$$eval(".mentor-files a[download]", async anchors=>Promise.all(anchors.map(async a=>{
    const response=await fetch(a.href);
    return [a.href,response.status,await response.text()];
  })));
  assert.equal(files.length,3);
  for(const [url,status,text] of files) {
    assert.ok(url.startsWith(base+"research-resources/"));
    assert.equal(status,200);
    assert.equal(text,readFileSync(resolve(root,url.slice(base.length)),"utf8"));
    assert.ok(text.startsWith("# ") && text.length>500);
  }
  const theme=()=>p.$eval("html",el=>el.dataset.theme);
  const original=await theme();
  await p.click(".theme-toggle");
  assert.equal(await theme(),original==="dark"?"light":"dark");
  await capture("mentorship-templates");
  await p.emulateMediaType("print");
  assert.equal(await p.$$eval(".mentor-pages section",list=>list.filter(s=>s.getClientRects().length).length),6);
  await p.emulateMediaType(null);
  await p.setJavaScriptEnabled(false);
  await goto("");
  await p.reload();
  await visible("#mentor-contact");
  assert.equal(await p.$$eval(".mentor-pages section",list=>list.filter(s=>s.getClientRects().length).length),6);
  assert.equal(await p.$eval("#mentor-mean",s=>s.textContent),"0.600");
  assert.deepEqual(errors,[]);
  console.log("PASS all 3 local templates, touch, theme change, print styles and JavaScript-free reading");
} finally {await browser.close();}
