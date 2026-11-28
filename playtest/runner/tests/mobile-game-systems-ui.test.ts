import {test,expect} from "@playwright/test";
import path from "node:path";
import fs from "node:fs";

const visualDir=path.resolve(__dirname,"../../../outputs/ui-visuals");
const mobileOnly=(name:string)=>name==="mobile-chromium";
const desktopOnly=(name:string)=>name==="desktop-chromium";
const reset=async(page:any)=>{
  await page.addInitScript(()=>{
    for(const key of ["copa_run_v6","copa_run_v6_last_good","copa_run_v5","copa_run_v5_last_good"])localStorage.removeItem(key);
    sessionStorage.removeItem("copa_run");
  });
};
const capture=async(page:any,name:string)=>{
  fs.mkdirSync(visualDir,{recursive:true});
  await page.screenshot({path:path.join(visualDir,name),fullPage:true});
};
const expectSurfaceFit=async(page:any,selector:string)=>{
  const result=await page.locator(selector).evaluate((content:HTMLElement)=>{
    const shell=(content.closest(".sheet")||content) as HTMLElement;
    const rect=shell.getBoundingClientRect();
    const visible=(element:HTMLElement)=>{
      const style=getComputedStyle(element),box=element.getBoundingClientRect();
      return style.display!=="none"&&style.visibility!=="hidden"&&Number(style.opacity)>.1&&box.width>0&&box.height>0;
    };
    const clippedControls=Array.from(content.querySelectorAll<HTMLElement>("button,input,select,textarea,a"))
      .filter(visible)
      .map(element=>({label:(element.innerText||element.getAttribute("aria-label")||"").trim().slice(0,40),rect:element.getBoundingClientRect()}))
      .filter(item=>item.rect.left<-1||item.rect.right>innerWidth+1);
    return{
      shell:{left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom},
      viewport:{width:innerWidth,height:innerHeight},
      pageOverflow:document.documentElement.scrollWidth-innerWidth,
      clippedControls,
    };
  });
  expect(result.pageOverflow,`${selector} caused horizontal page overflow`).toBeLessThanOrEqual(1);
  expect(result.shell.left,`${selector} escaped the left viewport edge`).toBeGreaterThanOrEqual(-1);
  expect(result.shell.right,`${selector} escaped the right viewport edge`).toBeLessThanOrEqual(result.viewport.width+1);
  expect(result.shell.top,`${selector} escaped the top viewport edge`).toBeGreaterThanOrEqual(-1);
  expect(result.shell.bottom,`${selector} escaped the bottom viewport edge`).toBeLessThanOrEqual(result.viewport.height+1);
  expect(result.clippedControls,`${selector} has horizontally clipped controls`).toEqual([]);
};
const reachDraw=async(page:any)=>{
  await page.evaluate(async()=>{const game=globalThis as any;game.CopaMobileShell.newRun();await game.quickStart();if(game._countryDraftPromise)await game._countryDraftPromise;await game.quickAll();});
  await expect(page.locator("#postClubName")).toBeVisible();
  await expect(page.locator(".pc-insights article")).toHaveCount(3);
  await expect(page.locator(".pc-mini-pitch .pc-mini-player")).toHaveCount(11);
  await expect(page.locator(".pc-mini-pitch .pc-mini-player small")).toHaveCount(11);
  const playerLabels=await page.locator(".pc-mini-pitch .pc-mini-player small").allTextContents();
  expect(playerLabels.every((label:string)=>label.trim().length>0&&Array.from(label.trim()).length<=7)).toBe(true);
  expect(await page.locator(".pc-warning").count()).toBeGreaterThanOrEqual(1);
  await expectSurfaceFit(page,".postcard");
  const squadVisuals=await page.evaluate(()=>{
    const pitch=getComputedStyle(document.querySelector<HTMLElement>(".pc-mini-pitch")!);
    const warnings=[...document.querySelectorAll<HTMLElement>(".pc-warning")].map(node=>getComputedStyle(node).backgroundColor);
    const ratings=[...document.querySelectorAll<HTMLElement>(".pc-mini-player b")].map(node=>getComputedStyle(node).color);
    const insights=[...document.querySelectorAll<HTMLElement>(".pc-insights article")].map(node=>getComputedStyle(node).backgroundColor);
    const labels=[...document.querySelectorAll<HTMLElement>(".pc-mini-player small")].map(node=>({display:getComputedStyle(node).display,text:node.textContent||""}));
    return{pitch: `${pitch.backgroundColor} ${pitch.backgroundImage}`,warnings,ratings:[...new Set(ratings)],insights,labels};
  });
  expect(squadVisuals.pitch).toMatch(/31, 107, 69|radial-gradient/);
  expect(squadVisuals.warnings.every((value:string)=>value!=="rgba(0, 0, 0, 0)")).toBe(true);
  expect(squadVisuals.ratings.length).toBeGreaterThanOrEqual(1);
  expect(new Set(squadVisuals.insights).size).toBeGreaterThanOrEqual(2);
  expect(squadVisuals.labels.every((item:{display:string,text:string})=>item.display!=="none"&&item.text.trim())).toBe(true);
  await capture(page,"04-squad-ready.png");
  await page.locator("#postClubName").fill("Mobil Test FK");
  await page.evaluate(()=>(globalThis as any).pcGo());
  await expect(page.locator("#tournamentDraw")).toBeVisible();
};

test("locker-room tone icons keep their stroked size outside mobile-only styling",async({page},testInfo)=>{
  await page.goto("/?locker-icon-contract=1",{waitUntil:"domcontentloaded"});
  await page.evaluate(()=>{
    document.documentElement.classList.remove("copa-mobile-game");
    (globalThis as any).CopaMobileShell.openTeamTalk();
  });
  await expect(page.locator(".locker-room-modal")).toBeVisible();
  await expect(page.locator(".locker-tone svg")).toHaveCount(5);
  const icons=await page.locator(".locker-tone").evaluateAll((cards:HTMLElement[])=>cards.map(card=>{
    const svg=card.querySelector("svg") as SVGElement,path=svg.querySelector("path") as SVGPathElement,box=svg.getBoundingClientRect(),svgStyle=getComputedStyle(svg),pathStyle=getComputedStyle(path);
    return{
      cardDisplay:getComputedStyle(card).display,
      width:box.width,
      height:box.height,
      fill:svgStyle.fill,
      stroke:svgStyle.stroke,
      pathFill:pathStyle.fill,
      vectorEffect:path.getAttribute("vector-effect")
    };
  }));
  expect(icons).toHaveLength(5);
  expect(icons.every(icon=>icon.cardDisplay==="grid")).toBe(true);
  expect(icons.every(icon=>icon.width>=22&&icon.width<=24&&icon.height>=22&&icon.height<=24)).toBe(true);
  expect(icons.every(icon=>icon.fill==="none"&&icon.pathFill==="none"&&icon.stroke!=="none")).toBe(true);
  expect(icons.every(icon=>icon.vectorEffect==="non-scaling-stroke")).toBe(true);
  await capture(page,`05b-locker-room-icons-${testInfo.project.name}.png`);
});

test("native landing and chairman-first two-step setup read as a mobile game",async({page},testInfo)=>{
  test.skip(!mobileOnly(testInfo.project.name),"native phone presentation");
  await reset(page);
  await page.addInitScript(()=>localStorage.setItem("copa_meta_progression_v1",JSON.stringify({
    version:2,
    career:{reputation:632,licenses:1,unlockWindowOpen:true},
    mastery:{styles:{},formations:{},chairmen:{}},
    badges:[],archive:[],museum:{memories:[],hall:[]},
  })));
  await page.goto("/?native-game=1&visual=landing",{waitUntil:"domcontentloaded"});
  const landing=page.locator("#mobileGameLanding");
  await expect(landing).toBeVisible();
  await expect(landing).toContainText(/COPA LİFE|COPA LIFE/i);
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await capture(page,"01-native-landing.png");
  await page.locator('#mobileGameLanding button[onclick*="newRun"]').click();
  await expect(page.locator('#introSetup [data-mobile-step="1"]').first()).toBeVisible();
  expect(await page.locator('#introSetup [data-mobile-step="2"]').evaluateAll(nodes=>nodes.filter((node:any)=>node.offsetParent).length)).toBe(0);
  await expect(page.locator("#chairSelectionSurface")).toBeVisible();
  await expect(page.locator("#introSetup .v7-cta-stack")).toBeHidden();
  await expect(page.locator("#countryPick .country-name")).toHaveCount(6);
  await expect(page.locator("#countryPick [data-country='JP'] .country-new-ribbon")).toHaveCount(0);
  expect(await page.locator("#countryPick button").evaluateAll(buttons=>buttons.every(button=>button.querySelectorAll(".country-name").length===1))).toBe(true);
  await expect(page.locator("#introSetup>.metaline")).toBeHidden();
  const next=page.locator("[data-step-next]");
  await expect(next).toHaveCount(1);
  await page.locator(".js-chair-next").click();
  await expect(page.locator("#chairSelectionSurface")).toHaveClass(/is-chair-locked/);
  await expect(next).toHaveAttribute("aria-disabled","true");
  await next.click({force:true});
  await expect(page.locator('#introSetup [data-mobile-step="1"]').first()).toBeVisible();
  await expect(page.locator(".js-chair-lock-warning")).toContainText(/KİLİTLİ.*Devam etmek|LOCKED.*continue/);
  await capture(page,"02a-native-locked-chairman-next.png");
  await page.locator(".js-chair-prev").click();
  await expect(page.locator("#chairSelectionSurface")).not.toHaveClass(/is-chair-locked/);
  await expect(next).toHaveAttribute("aria-disabled","false");
  await next.click();
  await expect(page.locator('#introSetup [data-mobile-step="2"]').first()).toBeVisible();
  expect(await page.locator('#introSetup [data-mobile-step="1"]').evaluateAll(nodes=>nodes.filter((node:any)=>node.offsetParent).length)).toBe(0);
  await expect(page.locator(".formation-card-kicker")).toHaveCount(0);
  await expect(page.locator("#formpick .fbtn.sel .formation-card-name")).toBeVisible();
  const formationAlignment=await page.locator("#formpick .fbtn").evaluateAll(buttons=>buttons.map(button=>{
    const box=button.getBoundingClientRect(),row=button.querySelector(".formation-name-row")!.getBoundingClientRect();
    const name=button.querySelector(".formation-card-name")!.getBoundingClientRect(),lock=button.querySelector(".lockicon")?.getBoundingClientRect();
    return{
      horizontal:Math.abs((row.left+row.width/2)-(box.left+box.width/2)),
      vertical:Math.abs((row.top+row.height/2)-(box.top+box.height/2)),
      lockVertical:lock?Math.abs((lock.top+lock.height/2)-(name.top+name.height/2)):0
    };
  }));
  expect(formationAlignment.every(item=>item.horizontal<=2&&item.vertical<=2&&item.lockVertical<=2)).toBe(true);
  await expect(page.locator("#introSetup .v7-cta-stack")).toBeVisible();
  await expect(page.locator("#introSetup>.metaline")).toBeHidden();
  await expect(page.locator("#introSetup>.v7-footer-block")).toBeHidden();
  await expect(page.locator("#chairSelectionSurface")).toBeHidden();
  await expect(page.locator("#countryPick")).toBeVisible();
  await page.locator("#formpick .fbtn.locked").first().click();
  await expect(page.locator(".formation-unlock-modal")).toBeVisible();
  await page.locator(".formation-unlock-modal .btn-primary").click();
  await expect(page.locator(".formation-unlock-modal")).toBeHidden();
  await expect(page.locator("#startBtn")).toBeVisible();
  await page.evaluate(()=>{const modal=document.getElementById("modal");if(modal&&!modal.classList.contains("hidden"))(globalThis as any).closeModal();document.querySelector(".copa-coachmark")?.remove();});
  await capture(page,"02-native-chairman.png");
  await page.locator("#startBtn").click();
  await expect(page.locator(".style-select-modal")).toBeVisible();
  await expect(page.locator(".style-impact-grid span")).toHaveCount(10);
  expect(await page.locator(".style-impact-grid span").evaluateAll(nodes=>nodes.every(node=>getComputedStyle(node).backgroundColor!=="rgba(0, 0, 0, 0)"))).toBe(true);
  expect(await page.locator(".style-impact-grid span").evaluateAll(nodes=>nodes.every(node=>node.getBoundingClientRect().width<node.parentElement!.getBoundingClientRect().width*.8))).toBe(true);
  await expectSurfaceFit(page,".style-select-modal");
  await capture(page,"02b-style-selection.png");
  await page.evaluate(()=>(globalThis as any).closeModal());
  await page.evaluate(()=>(globalThis as any).showModal(`<div class="formation-unlock-modal"><div class="kithdr">TAKTİK LİSANSI</div><div class="kitsub">5-3-2 dizilişini kalıcı aç. İki tur arasında yalnız bir lisans kullanılabilir.</div><div class="bact"><button class="btn btn-primary">DİZİLİŞİ AÇ</button><button class="btn btn-ghost">VAZGEÇ</button></div></div>`));
  await expectSurfaceFit(page,".formation-unlock-modal");
  const licenseControls=await page.locator(".formation-unlock-modal").evaluate((modal:HTMLElement)=>{
    const copy=modal.querySelector(".kitsub")!.getBoundingClientRect(),buttons=[...modal.querySelectorAll("button")].map(node=>node.getBoundingClientRect());
    return{separated:buttons[0].top>=copy.bottom,nonOverlapping:buttons[1].top>=buttons[0].bottom};
  });
  expect(licenseControls).toEqual({separated:true,nonOverlapping:true});
  await capture(page,"02-native-setup-step3.png");
});

test("native landing remains centered at tablet portrait width",async({page},testInfo)=>{
  test.skip(!mobileOnly(testInfo.project.name),"native tablet presentation");
  await reset(page);
  await page.setViewportSize({width:760,height:1365});
  await page.goto("/?native-game=1&visual=tablet-landing",{waitUntil:"domcontentloaded"});
  await expect(page.locator("#mobileGameLanding")).toBeVisible();
  const layout=await page.evaluate(()=>{
    const rect=(selector:string)=>document.querySelector<HTMLElement>(selector)!.getBoundingClientRect();
    const content=rect(".mgl-content"),actions=rect(".mgl-actions");
    const sections=[".mgl-brand",".mgl-road",".mgl-board-wrap",".mgl-meta",".mgl-bottom"].map(rect);
    const center=(box:DOMRect)=>box.left+box.width/2;
    return{
      contentCenterDelta:Math.abs(center(content)-innerWidth/2),
      actionCenterDelta:Math.abs(center(actions)-innerWidth/2),
      widthDelta:Math.abs(content.width-actions.width),
      sectionEdgeDeltas:sections.map(box=>({
        left:Math.abs(box.left-content.left),
        right:Math.abs(box.right-content.right),
      })),
      pageOverflow:document.documentElement.scrollWidth-innerWidth,
    };
  });
  expect(layout.contentCenterDelta).toBeLessThanOrEqual(1);
  expect(layout.actionCenterDelta).toBeLessThanOrEqual(1);
  expect(layout.widthDelta).toBeLessThanOrEqual(1);
  expect(Math.max(...layout.sectionEdgeDeltas.flatMap(edge=>[edge.left,edge.right]))).toBeLessThanOrEqual(1);
  expect(layout.pageOverflow).toBeLessThanOrEqual(1);
  await capture(page,"01b-native-tablet-landing.png");
});

test("draft candidates keep only the two useful quick actions",async({page},testInfo)=>{
  test.skip(!mobileOnly(testInfo.project.name),"native phone presentation");
  await reset(page);
  await page.goto("/?native-game=1&visual=draft-controls",{waitUntil:"domcontentloaded"});
  await page.evaluate(async()=>{const game=globalThis as any;game.CopaMobileShell.newRun();await game.quickStart();if(game._countryDraftPromise)await game._countryDraftPromise;});
  await expect(page.locator("#draftThumbDock")).toBeHidden();
  await expect(page.locator("#mobileDraftContext")).toHaveCount(0);
  await expect(page.locator("#draftThumbDock .draft-thumb-head,#draftThumbDock [data-draft-filter]")).toHaveCount(0);
  await expect(page.locator("#draftThumbDock button")).toHaveCount(2);
  await expect(page.locator("#draftThumbDock #allBtn")).toBeHidden();
  await expect(page.locator("#draftThumbDock #undoBtn")).toBeHidden();
  const cashSurfaces=await page.locator("#draftKasaTile").evaluate((tile:HTMLElement)=>{
    const states=["kasa-rich","kasa-positive","kasa-zero","kasa-debt","kasa-deep-debt"];
    return states.map(state=>{
      tile.classList.remove(...states);tile.classList.add(state);
      const style=getComputedStyle(tile);
      return style.backgroundImage+"|"+style.backgroundColor;
    });
  });
  expect(new Set(cashSurfaces).size).toBe(5);
  await page.evaluate(()=>(globalThis as any).setBudget());
  await page.locator("#rollBtn").click();
  await expect(page.locator("#opts .opt")).toHaveCount(3);
  const countryWatermarks=await page.locator("#opts .opt:not(.hidden-player)").evaluateAll(cards=>cards.map(card=>{
    const pseudo=getComputedStyle(card,"::before");
    return{display:pseudo.display,content:pseudo.content};
  }));
  expect(countryWatermarks.every(mark=>mark.display==="none"&&(mark.content==="none"||mark.content==='""'))).toBe(true);
  await capture(page,"03a-draft-candidates-no-country-code.png");
  await expect(page.locator("#opts .opt-forecast")).toHaveCount(3);
  await expect(page.locator("#opts .opt .ctx")).toHaveCount(0);
  const candidateHeading=await page.locator("#opts .opt").first().evaluate((card:HTMLElement)=>{
    const power=card.querySelector<HTMLElement>(".ovb")!.getBoundingClientRect();
    const name=card.querySelector<HTMLElement>(".pn")!.getBoundingClientRect();
    return{powerLeftOfName:power.right<=name.left+1,powerFont:Number.parseFloat(getComputedStyle(card.querySelector<HTMLElement>(".ovb")!).fontSize)};
  });
  expect(candidateHeading.powerLeftOfName).toBe(true);
  expect(candidateHeading.powerFont).toBeGreaterThanOrEqual(18);
  await page.evaluate(()=>{
    const game=globalThis as any;
    game.eval("currentOpts[0].bargain=true;currentOpts[0].discountPct=25;currentOpts[0].oldPrice=Math.max(2,currentOpts[0].price+2);renderOpts()");
  });
  const discountLayout=await page.locator("#opts .opt").first().evaluate((card:HTMLElement)=>{
    const power=card.querySelector<HTMLElement>(".ovb")!.getBoundingClientRect();
    const priceStackElement=card.querySelector<HTMLElement>(".price")!;
    const priceStack=priceStackElement.getBoundingClientRect();
    const price=card.querySelector<HTMLElement>(".price .p")!.getBoundingClientRect();
    const badge=card.querySelector<HTMLElement>(".discount-badge")!.getBoundingClientRect();
    const oldPrice=card.querySelector<HTMLElement>(".oldp")!;
    return{below:badge.top>=price.bottom-1,inside:badge.right<=card.getBoundingClientRect().right+1,text:card.querySelector<HTMLElement>(".discount-badge")!.innerText,oldPrice:oldPrice.innerText,unified:priceStackElement.classList.contains("bargain-price")&&!!card.querySelector(".dealmeta"),aligned:Math.abs(power.height-priceStack.height)<=1,oldPriceStruck:getComputedStyle(oldPrice).textDecorationLine.includes("line-through")};
  });
  expect(discountLayout.below).toBe(true);
  expect(discountLayout.inside).toBe(true);
  expect(discountLayout.text).toBe("−25%");
  expect(discountLayout.oldPrice).toMatch(/^€\d+M$/);
  expect(discountLayout.unified).toBe(true);
  expect(discountLayout.aligned).toBe(true);
  expect(discountLayout.oldPriceStruck).toBe(true);
  await expect(page.locator("#draftThumbDock")).toBeVisible();
  await expect(page.locator("#draftThumbDock #allBtn")).toBeVisible();
  await expect(page.locator("#rollBtn")).toBeDisabled();
  const lockedRoll=await page.evaluate(()=>{
    const game=globalThis as any,beforeDeadline=document.getElementById("ddClock")!.textContent,beforeOptions=document.getElementById("opts")!.textContent,result=game.roll();
    return{result,options:document.getElementById("opts")!.textContent===beforeOptions,deadline:document.getElementById("ddClock")!.textContent===beforeDeadline};
  });
  expect(lockedRoll).toEqual({result:false,options:true,deadline:true});
  const controlOrder=await page.evaluate(()=>{
    const opts=document.getElementById("opts")!.getBoundingClientRect(),auto=document.getElementById("allBtn")!.getBoundingClientRect(),reroll=document.getElementById("rerollBtn")!.getBoundingClientRect();
    return{autoAfterCandidates:auto.top>=opts.bottom-1,rerollAfterAuto:reroll.top>=auto.bottom-1};
  });
  expect(controlOrder).toEqual({autoAfterCandidates:true,rerollAfterAuto:true});
  expect(await page.evaluate(()=>(globalThis as any)._draftPositionFilter)).toBe("ALL");
  const gallery=await page.locator("#opts").evaluate((element:HTMLElement)=>({overflow:element.scrollWidth-element.clientWidth,pageOverflow:document.documentElement.scrollWidth-innerWidth,columns:getComputedStyle(element).gridAutoColumns}));
  expect(gallery.overflow).toBeGreaterThan(0);
  expect(gallery.pageOverflow).toBeLessThanOrEqual(1);
  const selectionFeedback=await page.evaluate(()=>{
    const game=globalThis as any,card=document.querySelector<HTMLElement>("#opts .opt")!;
    let haptic:unknown=null;
    game.CopaMobileExperience.haptic=(pattern:unknown)=>{haptic=pattern;};
    card.click();
    return{selecting:card.classList.contains("is-selecting"),busy:card.getAttribute("aria-busy"),haptic};
  });
  expect(selectionFeedback).toEqual({selecting:false,busy:null,haptic:10});
  await expect(page.locator("#draftThumbDock #undoBtn")).toBeVisible();
  await expect(page.locator("#draftThumbDock #allBtn")).toBeVisible();
  await expect(page.locator("#draftThumbDock #undoBtn")).toContainText(/geri al|undo/i);
  await expect(page.locator("#draftThumbDock")).toHaveClass(/has-undo/);
  const rollQuickActions=await page.locator("#draftThumbDock .draft-quick-actions").evaluate((actions:HTMLElement)=>{
    const auto=actions.querySelector<HTMLElement>("#allBtn")!.getBoundingClientRect();
    const undo=actions.querySelector<HTMLElement>("#undoBtn")!.getBoundingClientRect();
    return{sameRow:Math.abs(auto.top-undo.top)<=1,overflow:actions.scrollWidth-actions.clientWidth};
  });
  expect(rollQuickActions).toEqual({sameRow:true,overflow:0});
  await capture(page,"03-draft-candidate-gallery.png");
});

test("narrow web draft keeps player prices and cash figures inside their surfaces",async({page},testInfo)=>{
  test.skip(!desktopOnly(testInfo.project.name),"narrow web presentation");
  await reset(page);
  await page.setViewportSize({width:652,height:900});
  await page.goto("/?visual=narrow-web-draft",{waitUntil:"domcontentloaded"});
  await page.evaluate(async()=>{
    const game=globalThis as any;
    game.CopaMobileShell.newRun();
    await game.quickStart();
    if(game._countryDraftPromise)await game._countryDraftPromise;
  });
  await page.locator("#rollBtn").click();
  await expect(page.locator("#opts .opt")).toHaveCount(3);

  const measure=()=>page.evaluate(()=>{
    const inside=(child:DOMRect,parent:DOMRect)=>child.left>=parent.left-1&&child.right<=parent.right+1&&child.top>=parent.top-1&&child.bottom<=parent.bottom+1;
    const cash=document.querySelector<HTMLElement>("#draftKasaTile")!;
    const cashRect=cash.getBoundingClientRect();
    const cashFigures=["#draftKasaV","#draftKasaDebt","#draftKasaSpent","#draftKasaStatus"].map(selector=>{
      const element=document.querySelector<HTMLElement>(selector)!;
      const rect=element.getBoundingClientRect();
      return{selector,text:(element.innerText||"").trim(),visible:rect.width>0&&rect.height>0,inside:inside(rect,cashRect)};
    });
    const prices=[...document.querySelectorAll<HTMLElement>("#opts .opt")].map(card=>{
      const cardRect=card.getBoundingClientRect();
      const price=card.querySelector<HTMLElement>(".price .p")!;
      const rect=price.getBoundingClientRect();
      return{text:(price.innerText||"").trim(),visible:rect.width>0&&rect.height>0,inside:inside(rect,cardRect),card:{left:cardRect.left,right:cardRect.right,top:cardRect.top,bottom:cardRect.bottom},price:{left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom}};
    });
    return{cashFigures,prices,pageOverflow:document.documentElement.scrollWidth-innerWidth};
  });

  for(const width of [652,390]){
    await page.setViewportSize({width,height:900});
    const layout=await measure();
    expect(layout.pageOverflow,`${width}px viewport overflow`).toBeLessThanOrEqual(1);
    expect(layout.cashFigures,`${width}px cash figures`).toEqual(layout.cashFigures.map(item=>({...item,visible:true,inside:true})));
    expect(layout.cashFigures.every(item=>item.text.length>0),`${width}px cash text`).toBe(true);
    expect(layout.prices.every(item=>item.visible&&item.inside&&/^€\d+M$/.test(item.text)),`${width}px player prices ${JSON.stringify(layout.prices)}`).toBe(true);
  }
  await page.setViewportSize({width:652,height:900});
  await capture(page,"03b-narrow-web-draft-finances.png");
});

test("captain recommendation has contextual ratings and a distinct animated highlight",async({page},testInfo)=>{
  test.skip(!mobileOnly(testInfo.project.name),"native phone presentation");
  await reset(page);
  await page.goto("/?native-game=1&visual=captain",{waitUntil:"domcontentloaded"});
  await page.evaluate(async()=>{
    const game=globalThis as any;
    await game.quickStart();
    if(game._countryDraftPromise)await game._countryDraftPromise;
    await game.quickAll();
    game.closeModal();
    game.pickCaptain();
  });
  await expect(page.locator(".captain-picker")).toBeVisible();
  await expect(page.locator(".cap-card")).toHaveCount(11);
  await expect(page.locator(".cap-card-suggest")).toHaveCount(1);
  await page.waitForFunction(() => {
    const card = document.querySelector<HTMLElement>(".cap-card-suggest");
    return !!card && getComputedStyle(card).backgroundImage.includes("linear-gradient");
  });
  const captainVisuals=await page.evaluate(()=>{
    const card=document.querySelector<HTMLElement>(".cap-card-suggest")!,badge=card.querySelector<HTMLElement>(".cap-card-badge")!;
    const powers=[...document.querySelectorAll<HTMLElement>(".cap-card-power")];
    const cardStyle=getComputedStyle(card),badgeStyle=getComputedStyle(badge);
    return{powerValues:powers.map(node=>Number(node.textContent)),powerTokens:powers.map(node=>node.style.getPropertyValue("--cap-power").trim()),cardBackground:cardStyle.backgroundImage,badgeBackground:badgeStyle.backgroundColor,badgeColor:badgeStyle.color,animation:cardStyle.animationName};
  });
  expect(captainVisuals.powerValues.every(value=>Number.isFinite(value)&&value>=1&&value<=100)).toBe(true);
  expect(captainVisuals.powerTokens.every(Boolean)).toBe(true);
  expect(captainVisuals.cardBackground).toContain("linear-gradient");
  expect(captainVisuals.badgeBackground).toBe("rgb(10, 17, 24)");
  expect(captainVisuals.badgeColor).toBe("rgb(255, 255, 255)");
  expect(captainVisuals.animation).toContain("capRecommendGlow");
  await expectSurfaceFit(page,".captain-picker");
  await capture(page,"03e-captain-picker.png");
});

test("compact draw ceremony reveals a ball and preserves accessible controls",async({page},testInfo)=>{
  test.skip(!mobileOnly(testInfo.project.name),"native phone presentation");
  await reset(page);
  await page.goto("/?native-game=1&visual=draw",{waitUntil:"domcontentloaded"});
  await reachDraw(page);
  const foreignClubs=await page.evaluate(()=>{
    const game=globalThis as any,data=game.countryGameData(game.selectedCountry);
    const domestic=new Set((data[1]||[]).map((name:any)=>String(name).trim().toLocaleLowerCase()));
    for(const player of data[0]||[]){
      const club=Array.isArray(player)?player[3]:player?.club||player?.team;
      if(club)domestic.add(String(club).trim().toLocaleLowerCase());
    }
    if(game.selectedCountry==="JP"){
      for(const city of game.CopaTournamentRuntime.domesticReserveTeams())domestic.add(String(city).trim().toLocaleLowerCase());
    }
    const label=game.countryDisplayName(game.selectedCountry,game.LANG).toLocaleLowerCase();
    return Object.values(game.tournament.teams).filter((team:any)=>team.id!=="player").map((team:any)=>team.name).filter((name:string)=>!domestic.has(name.trim().toLocaleLowerCase())&&!name.toLocaleLowerCase().startsWith(label+" "));
  });
  expect(foreignClubs).toEqual([]);
  await expect(page.locator("#phaserDrawStage canvas")).toBeHidden();
  await expect(page.locator(".td-machine>.td-pot-card")).toBeVisible();
  await expect(page.locator(".td-pot-card>.td-ball")).toBeVisible();
  await expect(page.locator(".td-group")).toHaveCount(8);
  await expect(page.locator(".td-group.is-eligible")).toHaveCount(8);
  await expect(page.locator("[data-hold-draw]")).toContainText(/basılı tut|hold/i);
  await expect(page.locator(".td-actions .btn-primary")).toBeVisible();
  expect(await page.evaluate(()=>getComputedStyle(document.body).overflowY)).toBe("hidden");
  expect(await page.evaluate(()=>getComputedStyle(document.documentElement).overflowY)).toBe("hidden");
  await page.locator("[data-hold-draw]").click();
  await page.waitForTimeout(120);
  await expect(page.locator(".td-progress")).toHaveAttribute("aria-valuenow","0");
  await capture(page,"03-phaser-draw.png");
  await page.locator(".td-actions .btn-primary").click();
  await expect.poll(()=>page.locator(".td-progress").getAttribute("aria-valuenow")).toBe("1");
  await expect(page.locator(".td-transfer-band")).toBeVisible();
  const drawSummaryLayout=await page.evaluate(()=>{
    const pot=document.querySelector<HTMLElement>(".td-pot-card")!,ball=document.querySelector<HTMLElement>(".td-pot-card>.td-ball")!,band=document.querySelector<HTMLElement>(".td-transfer-band")!;
    const parts=[...band.children].map(node=>(node as HTMLElement).getBoundingClientRect());
    const potRect=pot.getBoundingClientRect(),ballRect=ball.getBoundingClientRect();
    const centers=parts.map(rect=>rect.top+rect.height/2);
    return{ballAtRight:potRect.right-ballRect.right<14,sameRow:Math.max(...centers)-Math.min(...centers)<2};
  });
  expect(drawSummaryLayout).toEqual({ballAtRight:true,sameRow:true});
  await expect(page.locator(".td-group.is-target")).toHaveCount(1);
  await capture(page,"03b-draw-after-ball.png");
  await expect(page.locator("#tournamentDrawLive")).not.toHaveText(/Sıradaki top hazır|Next ball is ready/);
});

test("holding quick draw completes the ceremony and reduced motion stays explicit",async({page},testInfo)=>{
  test.skip(!mobileOnly(testInfo.project.name),"native phone presentation");
  await reset(page);
  await page.goto("/?native-game=1&visual=hold-draw",{waitUntil:"domcontentloaded"});
  await reachDraw(page);
  await page.evaluate(()=>{document.body.classList.add("reduced-motion");const game=globalThis as any;game.CopaTournamentUI.renderDraw(document.getElementById("tournamentDrawApp"),game.tournament,game.CopaTournamentRuntime.copy());});
  await expect(page.locator(".td-motion-note")).toBeVisible();
  const quick=page.locator("[data-hold-draw]");
  await quick.dispatchEvent("pointerdown",{pointerType:"touch",button:0});
  await page.waitForTimeout(760);
  await expect(page.locator(".td-progress")).toHaveAttribute("aria-valuenow","32");
  const completedBallAlignment=await page.locator(".td-pot-card>.td-ball").evaluate((ball:HTMLElement)=>{
    const mark=ball.querySelector<HTMLElement>("span")!,outer=ball.getBoundingClientRect(),inner=mark.getBoundingClientRect();
    return{horizontal:Math.abs((outer.left+outer.width/2)-(inner.left+inner.width/2)),vertical:Math.abs((outer.top+outer.height/2)-(inner.top+inner.height/2))};
  });
  expect(completedBallAlignment.horizontal).toBeLessThanOrEqual(1);
  expect(completedBallAlignment.vertical).toBeLessThanOrEqual(1);
});

test("preparation, mobile routes and locker-room talk are playable",async({page},testInfo)=>{
  test.setTimeout(120_000);
  test.skip(!mobileOnly(testInfo.project.name),"native phone presentation");
  await reset(page);
  await page.goto("/?native-game=1&visual=systems",{waitUntil:"domcontentloaded"});
  await reachDraw(page);
  await page.evaluate(()=>{const game=globalThis as any;game.fastTournamentDraw();game.finishTournamentDraw();game.setCaptain(0);game.pendingChairmanEvent=null;game.CopaClubFiles.select("debt");game.closeModal();});
  await expect(page.locator("#hub")).toBeVisible();
  const metricSurfaces=await page.locator("#hub .hub-stat-row").evaluate((row:HTMLElement)=>
    [...row.children].map(node=>{
      const style=getComputedStyle(node);
      return{backgroundColor:style.backgroundColor,backgroundImage:style.backgroundImage,accent:style.getPropertyValue("--metric-accent").trim()};
    })
  );
  expect(metricSurfaces.every(surface=>surface.backgroundColor!=="rgba(0, 0, 0, 0)")).toBe(true);
  expect(metricSurfaces.every(surface=>surface.backgroundImage!=="none")).toBe(true);
  expect(metricSurfaces.every(surface=>surface.accent.length>0)).toBe(true);
  expect(new Set(metricSurfaces.map(surface=>surface.backgroundImage)).size).toBeGreaterThanOrEqual(2);
  const cashValueContrast=await page.locator("#kasaTile").evaluate((tile:HTMLElement)=>{
    const states=["kasa-rich","kasa-positive","kasa-zero","kasa-debt","kasa-deep-debt"];
    const original=states.find(state=>tile.classList.contains(state));
    const parse=(value:string)=>{
      const channels=(value.match(/[\d.]+/g)||[]).slice(0,3).map(Number);
      const scale=/^color\(srgb/i.test(value)?1:255;
      return channels.map(channel=>channel/scale);
    };
    const luminance=(value:string)=>{
      const channels=parse(value).map(normalized=>normalized<=.03928?normalized/12.92:Math.pow((normalized+.055)/1.055,2.4));
      return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;
    };
    const contrast=(foreground:string,background:string)=>{
      const a=luminance(foreground),b=luminance(background);
      return(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    };
    const value=tile.querySelector<HTMLElement>(".kasa-main-val")!;
    tile.style.setProperty("transition","none","important");
    value.style.setProperty("transition","none","important");
    const backgrounds=["rgb(10, 17, 24)","rgb(39, 52, 60)"];
    const results=states.map(state=>{
      tile.classList.remove(...states);
      tile.classList.add(state);
      void value.offsetWidth;
      const color=getComputedStyle(value).color;
      const token=getComputedStyle(tile).getPropertyValue("--cash-value-text").trim();
      return{state,color,token,minimum:Math.min(...backgrounds.map(background=>contrast(color,background)))};
    });
    tile.classList.remove(...states);
    if(original)tile.classList.add(original);
    tile.style.removeProperty("transition");
    value.style.removeProperty("transition");
    return results;
  });
  expect(new Set(cashValueContrast.map(result=>result.color)).size,JSON.stringify(cashValueContrast)).toBe(5);
  expect(new Set(cashValueContrast.map(result=>result.token)).size).toBe(5);
  expect(cashValueContrast.every(result=>result.minimum>=4.5),JSON.stringify(cashValueContrast)).toBe(true);
  await capture(page,"03b-context-metrics.png");
  await expect(page.locator("#feedwrap")).toBeVisible();
  expect(await page.locator("#feedwrap").evaluate(node=>node.parentElement?.classList.contains("hcol-l"))).toBe(true);
  const versusLayout=await page.locator(".vsbar").evaluate((bar:HTMLElement)=>{
    const youCrest=bar.querySelector<HTMLElement>(".you .vs-crest")!.getBoundingClientRect(),youText=bar.querySelector<HTMLElement>(".you .vs-ti")!.getBoundingClientRect();
    const oppCrest=bar.querySelector<HTMLElement>(".opp .vs-crest")!.getBoundingClientRect(),oppText=bar.querySelector<HTMLElement>(".opp .vs-ti")!.getBoundingClientRect();
    return{youOrdered:youCrest.right<=youText.left+1,oppOrdered:oppText.right<=oppCrest.left+1,scoutInMiddle:!!bar.querySelector(".mid>.vsscout")};
  });
  expect(versusLayout).toEqual({youOrdered:true,oppOrdered:true,scoutInMiddle:false});
  expect(await page.locator(".context-metric").evaluateAll(nodes=>nodes.every(node=>getComputedStyle(node).backgroundColor!=="rgba(0, 0, 0, 0)"||getComputedStyle(node).backgroundImage!=="none"))).toBe(true);
  await expect(page.locator("#nativeHubNav button")).toHaveCount(5);
  await page.locator('#nativeHubNav [data-native-target="sidefield"]').click();
  await expect(page.locator("#sideFieldRoute")).toBeVisible();
  await expect(page.locator(".ys-hero h1")).toHaveText("RİSK");
  await expect(page.locator(".ys-match-card")).toHaveCount(15);
  await page.locator(".ys-match-card .ys-odds button:not([disabled])").first().click();
  await expect(page.locator(".ys-slip")).toBeVisible();
  await expect(page.locator(".ys-fineprint")).toContainText(/oyun içi kulüp kasası|in-game club funds/i);
  await page.locator(".ys-slip-close").click();
  await page.locator('#nativeHubNav [data-native-target="match"]').click();
  const coachmark=page.locator(".copa-coachmark");
  if(await coachmark.isVisible())await coachmark.locator(".copa-coachmark-ok").click();
  await page.locator("#kasaTile").click();
  await expect(page.locator(".cash-detail-sheet")).toBeVisible();
  await page.locator(".cash-detail-info").click();
  await expect(page.locator(".cash-mechanic-sheet")).toBeVisible();
  await expect(page.locator(".cash-mechanic-rules article")).toHaveCount(4);
  await page.setViewportSize({width:760,height:390});
  const cashGuideLayout=await page.locator(".cash-mechanic-sheet").evaluate((sheet:HTMLElement)=>{
    const parse=(value:string)=>(value.match(/[\d.]+/g)||[]).slice(0,3).map(Number);
    const luminance=(rgb:number[])=>{
      const channels=rgb.map(value=>{const n=value/255;return n<=.03928?n/12.92:Math.pow((n+.055)/1.055,2.4);});
      return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;
    };
    const contrast=(foreground:string,background:string)=>{
      const a=luminance(parse(foreground)),b=luminance(parse(background));
      return(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    };
    const header=sheet.querySelector<HTMLElement>("header")!,icon=header.querySelector<SVGElement>("svg")!,copy=header.querySelector<HTMLElement>("div")!;
    const articles=[...sheet.querySelectorAll<HTMLElement>(".cash-mechanic-rules article")];
    const firstText=articles[0].querySelector<HTMLElement>("p")!;
    const firstNumber=articles[0].querySelector<HTMLElement>("i")!;
    const sheetRect=sheet.getBoundingClientRect(),iconRect=icon.getBoundingClientRect(),copyRect=copy.getBoundingClientRect();
    return{
      headerOrdered:iconRect.right<=copyRect.left,
      leftInset:Math.min(...articles.map(article=>article.getBoundingClientRect().left-sheetRect.left)),
      rightInset:Math.min(...articles.map(article=>sheetRect.right-article.getBoundingClientRect().right)),
      textContrast:contrast(getComputedStyle(firstText).color,getComputedStyle(articles[0]).backgroundColor),
      numberContrast:contrast(getComputedStyle(firstNumber).color,getComputedStyle(firstNumber).backgroundColor),
      pageOverflow:document.documentElement.scrollWidth-innerWidth,
    };
  });
  expect(cashGuideLayout.headerOrdered).toBe(true);
  expect(cashGuideLayout.leftInset).toBeGreaterThanOrEqual(12);
  expect(cashGuideLayout.rightInset).toBeGreaterThanOrEqual(12);
  expect(cashGuideLayout.textContrast).toBeGreaterThanOrEqual(4.5);
  expect(cashGuideLayout.numberContrast).toBeGreaterThanOrEqual(4.5);
  expect(cashGuideLayout.pageOverflow).toBeLessThanOrEqual(1);
  await expectSurfaceFit(page,".cash-mechanic-sheet");
  await capture(page,"03c-cash-guide.png");
  await page.evaluate(()=>(globalThis as any).closeModal());
  await page.setViewportSize({width:447,height:799});
  await page.locator("#kasaTile").click();
  await expect(page.locator(".cash-detail-sheet")).toBeVisible();
  await expect(page.locator(".cash-detail-metrics article")).toHaveCount(4);
  const cashDetailLayout=await page.locator(".cash-detail-sheet").evaluate((sheet:HTMLElement)=>{
    const parse=(value:string)=>(value.match(/[\d.]+/g)||[]).slice(0,3).map(Number);
    const luminance=(rgb:number[])=>{
      const channels=rgb.map(value=>{const n=value/255;return n<=.03928?n/12.92:Math.pow((n+.055)/1.055,2.4);});
      return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;
    };
    const contrast=(foreground:string,background:string)=>{
      const a=luminance(parse(foreground)),b=luminance(parse(background));
      return(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    };
    const header=sheet.querySelector<HTMLElement>("header")!;
    const title=header.querySelector<HTMLElement>("div")!;
    const status=header.querySelector<HTMLElement>("em")!;
    const hero=sheet.querySelector<HTMLElement>(".cash-detail-hero")!;
    const amount=hero.querySelector<HTMLElement>("div:first-child > b")!;
    const history=sheet.querySelector<HTMLElement>(".cash-history")!;
    const historyAmount=history.querySelector<HTMLElement>("li > strong")!;
    const polyline=hero.querySelector<SVGPolylineElement>("polyline")!;
    const titleRect=title.getBoundingClientRect(),statusRect=status.getBoundingClientRect();
    return{
      headerOrdered:titleRect.right<=statusRect.left,
      kickerFits:title.querySelector<HTMLElement>("span")!.scrollWidth<=title.querySelector<HTMLElement>("span")!.clientWidth+1,
      amountContrast:contrast(getComputedStyle(amount).color,getComputedStyle(hero).backgroundColor),
      historyContrast:contrast(getComputedStyle(historyAmount).color,getComputedStyle(history).backgroundColor),
      chartStroke:getComputedStyle(polyline).stroke,
      pageOverflow:document.documentElement.scrollWidth-innerWidth,
    };
  });
  expect(cashDetailLayout.headerOrdered).toBe(true);
  expect(cashDetailLayout.kickerFits).toBe(true);
  expect(cashDetailLayout.amountContrast).toBeGreaterThanOrEqual(4.5);
  expect(cashDetailLayout.historyContrast).toBeGreaterThanOrEqual(4.5);
  expect(cashDetailLayout.chartStroke).not.toBe("none");
  expect(cashDetailLayout.chartStroke).not.toBe("rgb(0, 0, 0)");
  expect(cashDetailLayout.pageOverflow).toBeLessThanOrEqual(1);
  await expectSurfaceFit(page,".cash-detail-sheet");
  await capture(page,"03d-cash-details.png");
  await page.evaluate(()=>(globalThis as any).closeModal());
  await page.setViewportSize({width:430,height:932});
  await page.locator("#presBtn").evaluate((button:HTMLButtonElement)=>button.click());
  await expect(page.locator("#toastContainer")).toContainText(/quarter-final|çeyrek final/i);
  const matchRoute=page.locator('#nativeHubNav [data-native-target="match"]');
  if(await matchRoute.getAttribute("aria-current")!=="page")await matchRoute.click();
  await expect(matchRoute).toHaveAttribute("aria-current","page");
  await expect(page.locator("#hubPitch")).toBeVisible();
  await expect(page.locator("#hubPitch .roundel.full")).toHaveCount(11);
  const actionPanel=page.locator("#mobileActionDock .actionbtns:visible, #hub .hub-action-panel .actionbtns:visible").first();
  await expect(actionPanel).toBeVisible();
  const removedDockMarker=await page.evaluate(()=>{
    const column=document.querySelector("#hub .hcol-l");
    const marker=[...(column?.childNodes||[])].find(node=>node.nodeType===Node.COMMENT_NODE&&node.textContent==="copa-mobile-action-origin");
    if(!marker)return false;
    marker.remove();
    (globalThis as any).showModal('<div data-dock-redraw-test>HUB redraw</div>');
    return true;
  });
  expect(removedDockMarker).toBe(true);
  await expect(page.locator("[data-dock-redraw-test]")).toBeVisible();
  await expect(page.locator("#hub .hub-action-panel")).toHaveCount(1);
  await page.evaluate(()=>(globalThis as any).closeModal());
  await expect(actionPanel).toBeVisible();
  const readActionLayout=()=>actionPanel.evaluate((panel:HTMLElement)=>{
    const controls=["presBtn","talkBtn","playBtn"]
      .map(id=>document.getElementById(id)!)
      .filter(button=>!button.classList.contains("hidden")&&getComputedStyle(button).display!=="none")
      .map(button=>button.getBoundingClientRect());
    return{
      rows:new Set(controls.map(rect=>Math.round(rect.top))).size,
      panelOverflow:panel.scrollWidth-panel.clientWidth,
      widths:controls.map(rect=>Math.round(rect.width)),
    };
  });
  await expect.poll(async()=>{
    const layout=await readActionLayout();
    return layout.rows===1&&layout.panelOverflow<=1&&layout.widths.every(width=>width>=44);
  }).toBe(true);
  const actionLayout=await readActionLayout();
  expect(actionLayout.rows).toBe(1);
  expect(actionLayout.panelOverflow).toBeLessThanOrEqual(1);
  expect(actionLayout.widths.every(width=>width>=44)).toBe(true);
  await expect(page.locator("#playBtn svg")).toHaveCount(0);
  await expect(page.locator("#playBtn .dock-play-arrow")).toHaveText("→");
  await expect(page.locator("#matchModeToggle")).toHaveCount(0);
  expect(await page.locator("#playBtn").evaluate((button:HTMLElement)=>getComputedStyle(button).backgroundColor)).toBe("rgb(242, 74, 40)");
  await capture(page,"03e-match-action-dock.png");
  await page.evaluate(()=>(globalThis as any).showMatchModePicker((globalThis as any).squadPower((globalThis as any).round)));
  await expect(page.locator(".match-mode-modal")).toBeVisible();
  const matchModeLayout=await page.locator(".match-mode-modal").evaluate((modal:HTMLElement)=>{
    const buttons=[...modal.querySelectorAll<HTMLElement>(".match-mode-options button")].map(button=>button.getBoundingClientRect());
    const back=modal.querySelector<HTMLElement>(".match-mode-back")!;
    return{
      background:getComputedStyle(modal).backgroundColor,
      warningBackground:getComputedStyle(modal.querySelector<HTMLElement>(".match-mode-warnings span,.match-mode-clear")!).backgroundColor,
      buttonBackgrounds:[...modal.querySelectorAll<HTMLElement>(".match-mode-options button")].map(button=>getComputedStyle(button).backgroundColor),
      buttonRects:buttons.map(rect=>({top:rect.top,height:rect.height,bottom:rect.bottom})),
      aligned:Math.abs(buttons[0].top-buttons[1].top)<=1&&Math.abs(buttons[0].height-buttons[1].height)<=1,
      backGap:back.getBoundingClientRect().top-buttons[0].bottom,
      backHeight:back.getBoundingClientRect().height,
    };
  });
  expect(matchModeLayout.background).toBe("rgb(39, 52, 60)");
  expect(matchModeLayout.warningBackground).not.toBe("rgba(0, 0, 0, 0)");
  expect(matchModeLayout.buttonBackgrounds.every(color=>color==="rgb(23, 36, 45)")).toBe(true);
  expect(matchModeLayout.aligned,JSON.stringify(matchModeLayout.buttonRects)).toBe(true);
  expect(matchModeLayout.backGap).toBeGreaterThanOrEqual(8);
  expect(matchModeLayout.backHeight).toBeGreaterThanOrEqual(40);
  await expectSurfaceFit(page,".match-mode-modal");
  await capture(page,"03g-match-mode-modal.png");
  await page.evaluate(()=>(globalThis as any).closeModal());
  await expect(page.locator("#prepBtn")).toHaveCount(0);
  await page.locator('#nativeHubNav [data-native-target="market"]').evaluate((button:HTMLButtonElement)=>button.click());
  await expect(page.locator("#marketDecisionHeader")).toBeVisible();
  await expect(page.locator("#marketDecisionHeader .market-money span")).toHaveCount(2);
  await expect(page.locator("#marketDecisionHeader [role='meter']")).toBeVisible();
  await expect(page.locator("#marketDecisionHeader .market-filters")).toHaveCount(0);
  await expect(page.locator("#marketDecisionHeader")).not.toContainText(/BU TUR|THIS ROUND|HARCANAN|SPENT/i);
  await expect(page.locator("#shopcards")).not.toContainText(/KASA SONRASI|CASH AFTER/i);
  await expect(page.locator("#freeAgentRow")).not.toContainText(/KASA SONRASI|CASH AFTER/i);
  await capture(page,"03h-compact-market.png");
  await expect(page.locator("#freeAgentRow .free-agent-card")).toHaveCount(4);
  await expect(page.locator("#freeAgentRow .free-agent-review")).toHaveCount(0);
  await page.locator("#freeAgentRow .free-agent-card").first().click();
  await expect(page.locator(".free-agent-detail")).toBeVisible();
  await expect(page.locator(".free-agent-versus")).toBeVisible();
  await expect(page.locator(".free-agent-versus article")).toHaveCount(2);
  await expectSurfaceFit(page,".free-agent-detail");
  await capture(page,"03i-free-agent-comparison.png");
  await page.evaluate(()=>(globalThis as any).closeModal());
  await page.locator('#nativeHubNav [data-native-target="training"]').evaluate((button:HTMLButtonElement)=>button.click());
  await page.waitForTimeout(300);
  const trainingTabStyle=await page.locator('#nativeHubNav [data-native-target="training"]').evaluate((tab:HTMLElement)=>({
    color:getComputedStyle(tab).color,
    theme:document.documentElement.dataset.theme||"light",
  }));
  // Active navigation uses the single Copa action accent on every platform.
  expect(trainingTabStyle.color).toBe("rgb(242, 74, 40)");
  await expect(page.locator("#mobileTrainingRoute .prep-modal")).toBeVisible();
  await expect(page.locator("#mobileTrainingRoute h3")).toHaveText(/Antrenman Merkezi|Training Centre/);
  const trainingCopy=await page.locator("#mobileTrainingRoute .prep-modal").evaluate((modal:HTMLElement)=>{
    const eyebrow=modal.querySelector<HTMLElement>("header>span")!,title=modal.querySelector<HTMLElement>("h3")!,opponent=modal.querySelector<HTMLElement>(".mobile-opponent-analysis small")!;
    return{
      eyebrow:{color:getComputedStyle(eyebrow).color,opacity:getComputedStyle(eyebrow).opacity},
      title:{color:getComputedStyle(title).color,opacity:getComputedStyle(title).opacity},
      opponent:{color:getComputedStyle(opponent).color,opacity:getComputedStyle(opponent).opacity},
    };
  });
  expect(trainingCopy.eyebrow.opacity).toBe("1");
  expect(trainingCopy.title.opacity).toBe("1");
  expect(trainingCopy.opponent.opacity).toBe("1");
  expect(trainingCopy.eyebrow.color).not.toBe("rgb(10, 17, 24)");
  expect(trainingCopy.opponent.color).not.toBe("rgb(10, 17, 24)");
  await expect(page.locator(".prep-drill")).toHaveCount(7);
  const trainingBounds=await page.locator("#mobileTrainingRoute .prep-modal").evaluate((modal:HTMLElement)=>{
    const rect=modal.getBoundingClientRect();
    return{left:rect.left,right:rect.right,pageOverflow:document.documentElement.scrollWidth-innerWidth};
  });
  expect(trainingBounds.left).toBeGreaterThanOrEqual(-1);
  expect(trainingBounds.right).toBeLessThanOrEqual(431);
  expect(trainingBounds.pageOverflow).toBeLessThanOrEqual(1);
  await expect(page.locator(".mobile-opponent-analysis .mobile-training-scout")).toBeVisible();
  await page.locator(".mobile-opponent-analysis .mobile-training-scout").click();
  await expect(page.locator(".scout-report-modal")).toBeVisible();
  await page.evaluate(()=>(globalThis as any).closeModal());
  const drillSounds=await page.evaluate(()=>{
    const game=globalThis as any,heard:string[]=[];
    const hooks:{[key:string]:string}={sfxKick:"kick",sfxStamp:"stamp",sfxWhistle:"whistle",sfxTick:"tick",sfxSeat:"seat",sfxSave:"save",sfxFormation:"formation"};
    Object.entries(hooks).forEach(([name,label])=>game[name]=()=>heard.push(label));
    game.CopaPreparation.reset();
    ["finishing","defence","setpieces","penalties","cohesion","recovery","analysis"].forEach(id=>{
      game.CopaPreparation.select(id,"light",1);
      game.CopaPreparation.clear(id);
    });
    return heard;
  });
  expect(drillSounds).toEqual(["kick","stamp","whistle","tick","seat","save","formation"]);
  await page.locator('.prep-drill[data-drill="finishing"] [data-prep-level="light"]').click();
  await expect(page.locator("[data-prep-status]")).toContainText(/1 (hazırlık puanı|preparation point|training points)/i);
  await capture(page,"04-preparation-board.png");
  await page.locator(".prep-modal .btn-primary").click();
  await expect(page.locator('#nativeHubNav [data-native-target="match"]')).toHaveClass(/active/);
  await page.locator("#talkBtn").evaluate((button:HTMLButtonElement)=>button.click());
  await expect(page.locator(".locker-room-modal")).toBeVisible();
  await expectSurfaceFit(page,".locker-room-modal");
  await capture(page,"05-locker-room.png");
  await page.locator('[data-talk-target="attack"]').click();
  await page.locator('[data-tone="believe"]').click();
  await expect(page.locator(".locker-result")).toBeVisible();
  await expectSurfaceFit(page,".locker-result");
  await expect(page.locator(".locker-result-chips")).toContainText(/Odak|Focus/);
  await capture(page,"06-locker-room-result.png");
  await page.evaluate(()=>(globalThis as any).closeModal());
  await page.evaluate(async()=>{
    const game=globalThis as any;
    game.setTheme("dark");
    await game.CopaLazy.openMetaProgression();
  });
  await expect(page.locator(".meta-progress-modal")).toBeVisible();
  await expectSurfaceFit(page,".meta-progress-modal");
  await capture(page,"07-club-career-dark.png");
  await page.evaluate(()=>(globalThis as any).setTheme("light"));
  await expect(page.locator("html")).toHaveAttribute("data-theme","dark");
  await expect(page.locator("#themeSetting")).toHaveCount(0);
  await expectSurfaceFit(page,".meta-progress-modal");
  await capture(page,"08-club-career-dark-only.png");
});

test("market identity, free-agent comparison and relationship sheet stay compact",async({page},testInfo)=>{
  test.skip(!mobileOnly(testInfo.project.name),"native phone presentation");
  await reset(page);
  await page.goto("/?native-game=1&visual=market-relationships",{waitUntil:"domcontentloaded"});
  await reachDraw(page);
  await page.evaluate(()=>{const game=globalThis as any;game.fastTournamentDraw();game.finishTournamentDraw();game.setCaptain(0);game.closeModal();game.CopaMobileExperience.refresh();});
  await expect(page.locator("#hub")).toBeVisible();
  await expect(page.locator('#nativeHubNav [data-native-target="market"] .native-hub-market-dot')).toBeVisible();
  const navBadges=await page.evaluate(()=>{
    const training=document.querySelector<HTMLElement>('#nativeHubNav [data-native-target="training"]')!;
    const count=training.querySelector<HTMLElement>(".native-hub-tab-count")!;
    const market=document.querySelector<HTMLElement>('#nativeHubNav [data-native-target="market"]')!;
    const dot=market.querySelector<HTMLElement>(".native-hub-market-dot")!;
    const trainingBox=training.getBoundingClientRect(),countBox=count.getBoundingClientRect(),dotBox=dot.getBoundingClientRect();
    const countStyle=getComputedStyle(count),dotStyle=getComputedStyle(dot);
    return{
      countText:count.textContent?.trim(),
      countTopGap:Math.round(countBox.top-trainingBox.top),
      countRightGap:Math.round(trainingBox.right-countBox.right),
      countBackground:countStyle.backgroundColor,
      countBorderRadius:parseFloat(countStyle.borderRadius),
      dotRoundness:Math.abs(dotBox.width-dotBox.height),
      dotAnimation:dotStyle.animationName,
    };
  });
  expect(navBadges.countText).toBe("2/2");
  expect(navBadges.countTopGap).toBeGreaterThanOrEqual(4);
  expect(navBadges.countRightGap).toBeGreaterThanOrEqual(4);
  expect(navBadges.countBackground).not.toBe("rgba(0, 0, 0, 0)");
  expect(navBadges.countBorderRadius).toBeGreaterThanOrEqual(6);
  expect(navBadges.dotRoundness).toBeLessThanOrEqual(1);
  expect(navBadges.dotAnimation).toContain("hubMarketNoticePulse");
  await page.locator('#nativeHubNav [data-native-target="market"]').evaluate((button:HTMLButtonElement)=>button.click());
  await expect(page.locator('#nativeHubNav [data-native-target="market"] .native-hub-market-dot')).toBeHidden();
  await expect(page.locator("#marketDecisionHeader .market-condition small")).toBeVisible();
  await expect(page.locator("#marketDecisionHeader .market-money span")).toHaveCount(2);
  await expect(page.locator("#freeAgentRow .free-agent-card")).toHaveCount(4);
  await expect(page.locator("#freeAgentRow .free-agent-review")).toHaveCount(0);
  const marketSurfaces=await page.evaluate(()=>{
    const style=(selector:string)=>getComputedStyle(document.querySelector<HTMLElement>(selector)!);
    const card=style("#freeAgentRow .free-agent-card");
    const head=style("#freeAgentRow .free-agent-card .ct-head");
    const impact=style("#freeAgentRow .free-agent-impact span");
    const cash=style("#marketDecisionHeader .market-cash-panel");
    return{
      cardBackground:card.backgroundColor,
      cardBorder:card.borderLeftStyle,
      headBackground:head.backgroundColor,
      impactBackground:impact.backgroundColor,
      cashBackground:cash.backgroundColor,
    };
  });
  for(const [surface,value] of Object.entries(marketSurfaces)){
    if(surface==="cardBorder")expect(value).toBe("solid");
    else expect(value,`${surface} must be opaque`).not.toBe("rgba(0, 0, 0, 0)");
  }
  await capture(page,"06-market-opaque-surfaces.png");
  await page.locator("#freeAgentRow .free-agent-card").first().click();
  await expect(page.locator(".free-agent-detail")).toBeVisible();
  await expect(page.locator(".free-agent-versus article")).toHaveCount(2);
  await expectSurfaceFit(page,".free-agent-detail");
  await capture(page,"03i-free-agent-comparison.png");
  await page.evaluate(()=>{
    const game=globalThis as any;game.closeModal();
    game.CopaRelationships.restore({bonds:{"test oyuncu|CM":3},seenPlayers:[],pending:{key:"test oyuncu|CM",name:"Test Oyuncu",pos:"CM",personality:"professional",bond:3,type:"permission",round:2},eventCount:1,matchPower:0,startToken:1});
    game.CopaRelationships.showPending();
  });
  await expect(page.locator(".relationship-modal")).toBeVisible();
  await expect(page.locator(".relationship-choices button")).toHaveCount(3);
  await expectSurfaceFit(page,".relationship-modal");
  await capture(page,"03j-player-relationship.png");
  await page.evaluate(()=>{
    const game=globalThis as any;game.closeModal();
    const styles=["gegen","kontra","tiki"],chairs=["babacan","leydi","pinti"];
    styles.forEach((style,index)=>game.CopaMeta.recordRun({
      seed:9100+index,metaRun:100+index,country:"TR",team:`Müze ${index+1}`,formation:"4-4-2",style,chairman:chairs[index],identity:"test",
      round:7,playedMatches:7,wins:index===2?7:4,draws:0,won:index===2,power:80+index,cards:3,cash:2,score:"2-1",
      players:[0,1].map(offset=>({name:`Müze Oyuncu ${index*2+offset+1}`,pos:offset?"CM":"GK",ov:72+index+offset,age:24+offset}))
    }));
    const memories=game.CopaMeta.getState().museum.memories;
    memories.flatMap((memory:any)=>memory.players.map((player:any)=>[memory.id,player.id])).slice(0,5).forEach(([runId,playerId]:string[])=>game.CopaMeta.toggleHallPlayer(runId,playerId));
    game.CopaMeta.openProgression("museum");
  });
  await expect(page.locator(".meta-collection-grid article")).toHaveCount(8);
  await expect(page.locator(".meta-collection-grid article.is-complete")).toHaveCount(4);
  await expect(page.locator(".meta-token-bank")).toBeVisible();
  await expectSurfaceFit(page,".meta-progress-modal");
  await capture(page,"03k-museum-collections.png");
});

test("confidence crisis modal presents a polished, probability-free decision surface",async({page},testInfo)=>{
  await reset(page);
  await page.goto("/?visual=confidence-crisis",{waitUntil:"domcontentloaded"});
  await page.evaluate(()=>{
    const game=globalThis as any;
    game.setLang("tr");
    game.CopaRelationships.restore({
      bonds:{"arda yıldız|ST":3},
      seenPlayers:[],
      pending:{eventKind:"relationship",key:"arda yıldız|ST",name:"Arda Yıldız",pos:"ST",personality:"ambitious",bond:3,type:"confidence",round:4,groups:["stars"]},
      eventCount:1,
      matchPower:0,
      groupMood:{captain:0,youth:0,stars:0,local:0},
      startToken:1
    });
    game.CopaRelationships.showPending();
  });
  await expect(page.locator(".confidence-modal")).toBeVisible();
  await expect(page.locator(".confidence-modal h3")).toContainText("GÜVEN KRİZİ");
  await expect(page.locator(".confidence-player")).toContainText("Arda Yıldız");
  await expect(page.locator(".confidence-choice")).toHaveCount(3);
  await expect(page.locator(".confidence-choice.is-support")).toHaveCount(1);
  await expect(page.locator(".confidence-choice.is-boundary")).toHaveCount(1);
  await expect(page.locator(".confidence-choice.is-compromise")).toHaveCount(1);
  await expect(page.locator(".confidence-choice-context")).toHaveCount(3);
  await expect(page.locator(".confidence-choice").first()).toContainText("GÜVENİ ONAR");
  await expect(page.locator(".confidence-choice").nth(1)).toContainText("SINIR KOY");
  await expect(page.locator(".confidence-choice").nth(2)).toContainText("BAĞI KORU");
  await expect(page.locator(".confidence-modal")).not.toContainText(/%\s*\d/);
  await expectSurfaceFit(page,".confidence-modal");
  await capture(page,`confidence-crisis-${testInfo.project.name}.png`);
  await page.evaluate(()=>(globalThis as any).closeModal());
  await reachDraw(page);
  await page.evaluate(()=>{const game=globalThis as any;game.fastTournamentDraw();game.finishTournamentDraw();game.setCaptain(0);game.closeModal();});
  await expect(page.locator("#hub")).toBeVisible();
  await page.evaluate(()=>{
    const game=globalThis as any;
    game.CopaRelationships.restore({
      bonds:{"arda yıldız|ST":3},
      pending:{eventKind:"relationship",key:"arda yıldız|ST",name:"Arda Yıldız",pos:"ST",personality:"professional",bond:3,type:"confidence",round:2,groups:["stars"]},
      eventCount:1,
      matchPower:0,
      groupMood:{captain:0,youth:0,stars:0,local:0}
    });
    game.CopaRelationships.showPending();
  });
  await page.locator(".confidence-choice").first().click();
  await expect(page.locator("#relationshipNotice")).toBeVisible();
  await expect(page.locator("#relationshipNotice")).toContainText("OYUNCU GÜVENİ");
  await expect(page.locator("#relationshipNotice")).toContainText("Arda Yıldız");
  await page.locator("#relationshipNotice").scrollIntoViewIfNeeded();
  await expectSurfaceFit(page,"#relationshipNotice");
  await capture(page,`confidence-result-${testInfo.project.name}.png`);
});

test("legacy vault modal presents premium balance and route semantics",async({page},testInfo)=>{
  await reset(page);
  await page.goto("/?visual=legacy-vault",{waitUntil:"domcontentloaded"});
  await page.evaluate(()=>{
    const game=globalThis as any;
    game.setLang("tr");
    game.legacyFund=4;
    game.showLegacyBetModal();
  });
  await expect(page.locator(".legacy-kasa-modal")).toBeVisible();
  await expect(page.locator(".legacy-balance")).toContainText("€4M");
  await expect(page.locator(".legacy-choice")).toHaveCount(4);
  await expect(page.locator(".legacy-choice-safe")).toContainText("GÜVENLİ BÜYÜME");
  await expect(page.locator(".legacy-choice-risk")).toContainText("BÜYÜK SIÇRAMA");
  await expect(page.locator(".legacy-choice-balanced")).toContainText("DENGEYİ KORU");
  await expect(page.locator(".legacy-choice-store")).toContainText("MİRASI KORU");
  await expectSurfaceFit(page,".legacy-kasa-modal");
  await capture(page,`legacy-vault-${testInfo.project.name}.png`);
});

test("club files stay opt-in and never interrupt another hub route",async({page},testInfo)=>{
  test.skip(!mobileOnly(testInfo.project.name),"native phone presentation");
  await reset(page);
  await page.goto("/?native-game=1&visual=club-files",{waitUntil:"domcontentloaded"});
  await reachDraw(page);
  await page.evaluate(()=>{const game=globalThis as any;game.fastTournamentDraw();game.finishTournamentDraw();game.setCaptain(0);game.closeModal();});
  await page.locator('#nativeHubNav [data-native-target="market"]').click();
  await page.waitForTimeout(2500);
  await expect(page.locator("#modal")).toHaveClass(/hidden/);
  await page.locator('#nativeHubNav [data-native-target="career"]').click();
  const prompt=page.locator(".club-file-panel-pending");
  await expect(prompt).toBeVisible();
  await prompt.click();
  await expect(page.locator(".club-file-select")).toBeVisible();
  await page.locator(".club-file-options button").first().click();
  await expect(page.locator("#modal")).toHaveClass(/hidden/);
  expect(await page.evaluate(()=>(globalThis as any).CopaClubFiles.snapshot().selected)).toBe("debt");
  await expect(page.locator("#mobileCareerRoute .mobile-career-inline")).toBeVisible();
  await page.locator('#mobileCareerRoute .meta-tabs button[onclick*="growth"]').click();
  const directive=page.locator("#mobileCareerRoute .meta-directive:not([disabled])").first();
  await directive.click();
  await expect(page.locator("#modal")).toHaveClass(/hidden/);
  await expect(page.locator("#mobileCareerRoute .mobile-career-inline")).toBeVisible();
  await expect(page.locator("#mobileCareerRoute .meta-directive.is-selected")).toHaveCount(1);
});

test("narrow web cash detail follows the same below-value hierarchy as other metrics",async({page},testInfo)=>{
  test.skip(!desktopOnly(testInfo.project.name),"browser presentation regression");
  await reset(page);
  await page.setViewportSize({width:390,height:844});
  await page.goto("/?visual=narrow-web-metrics",{waitUntil:"domcontentloaded"});
  await reachDraw(page);
  await page.evaluate(()=>{const game=globalThis as any;game.fastTournamentDraw();game.finishTournamentDraw();game.setCaptain(0);game.closeModal();});
  const layout=await page.locator("#hub .hub-stat-row").evaluate((row:HTMLElement)=>{
    const cash=row.querySelector<HTMLElement>("#kasaTile")!,cashValue=cash.querySelector<HTMLElement>(".kasa-main-val")!,cashDetail=cash.querySelector<HTMLElement>(".kasa-detail-link")!;
    const chemistry=row.querySelector<HTMLElement>("#chemTile")!,chemValue=chemistry.querySelector<HTMLElement>(".mv")!,chemDetail=chemistry.querySelector<HTMLElement>(".ms")!;
    const cashRect=cash.getBoundingClientRect(),detailRect=cashDetail.getBoundingClientRect();
    return{
      cashBelow:detailRect.top>=cashValue.getBoundingClientRect().bottom-1,
      chemistryBelow:chemDetail.getBoundingClientRect().top>=chemValue.getBoundingClientRect().bottom-1,
      cashInside:detailRect.left>=cashRect.left-1&&detailRect.right<=cashRect.right+1&&detailRect.bottom<=cashRect.bottom+1,
      position:getComputedStyle(cashDetail).position,
      pageOverflow:document.documentElement.scrollWidth-innerWidth,
    };
  });
  expect(layout.cashBelow).toBe(true);
  expect(layout.chemistryBelow).toBe(true);
  expect(layout.cashInside).toBe(true);
  expect(layout.position).toBe("static");
  expect(layout.pageOverflow).toBeLessThanOrEqual(1);
});

test("browser career club-file prompt opens the objective picker",async({page},testInfo)=>{
  test.skip(!desktopOnly(testInfo.project.name),"browser presentation regression");
  await reset(page);
  await page.goto("/?visual=browser-club-files",{waitUntil:"domcontentloaded"});
  await reachDraw(page);
  await page.evaluate(()=>{
    const game=globalThis as any;
    game.fastTournamentDraw();
    game.finishTournamentDraw();
    game.setCaptain(0);
    game.closeModal();
    game.CopaMeta.openProgression("career");
  });
  const prompt=page.locator(".club-file-panel-pending");
  await expect(prompt).toBeVisible();
  await prompt.click();
  await expect(page.locator(".club-file-select")).toBeVisible();
  await expect(page.locator(".club-file-options button")).toHaveCount(3);
});

test("Phaser penalty canvas keeps ball and keeper directions tied to the core result",async({page},testInfo)=>{
  test.skip(!mobileOnly(testInfo.project.name),"native phone presentation");
  await reset(page);
  await page.goto("/?native-game=1&visual=penalties",{waitUntil:"domcontentloaded"});
  await page.evaluate(async()=>{const game=globalThis as any;game.CopaMobileShell.newRun();await game.quickStart();game._cheatPenaltyLaunch();});
  await expect(page.locator(".pen-modal")).toBeVisible({timeout:15_000});
  await expect(page.locator("#phaserPenaltyStage canvas")).toBeVisible({timeout:15_000});
  await expect(page.locator(".pen-field-instruction")).toBeVisible();
  await expect(page.locator(".pen-field-instruction")).toContainText(/PICK A CORNER|KÖŞEYİ SEÇ/);
  const fieldInstruction=await page.locator(".pen-field-instruction").evaluate((node:HTMLElement)=>{
    const goal=node.closest(".pen-goal")!.getBoundingClientRect(),rect=node.getBoundingClientRect();
    return{fontSize:Number.parseFloat(getComputedStyle(node.querySelector("span")!).fontSize),inside:rect.left>=goal.left&&rect.right<=goal.right&&rect.top>=goal.top&&rect.bottom<=goal.bottom,stageRole:document.querySelector("#phaserPenaltyStage")?.getAttribute("role")};
  });
  expect(fieldInstruction.fontSize).toBeGreaterThanOrEqual(9);
  expect(fieldInstruction.inside).toBe(true);
  expect(fieldInstruction.stageRole).toBe("img");
  await expectSurfaceFit(page,".pen-modal");
  fs.mkdirSync(visualDir,{recursive:true});
  await page.locator("#phaserPenaltyStage canvas").screenshot({path:path.join(visualDir,"09a-phaser-penalty-keeper-idle.png")});
  const directionLayout=await page.locator(".pen-dir-grid").evaluate((grid:HTMLElement)=>{
    const rects=[...grid.querySelectorAll<HTMLElement>(".pen-dir-btn")].map(button=>button.getBoundingClientRect());
    return{
      columns:getComputedStyle(grid).gridTemplateColumns.split(" ").length,
      rows:new Set(rects.map(rect=>Math.round(rect.top))).size,
      overflow:grid.scrollWidth-grid.clientWidth,
    };
  });
  expect(directionLayout.columns).toBe(3);
  expect(directionLayout.rows).toBe(1);
  expect(directionLayout.overflow).toBeLessThanOrEqual(1);
  await page.locator('.pen-dir-btn[data-dir="L"]').click();
  const result=await page.evaluate(()=>{
    const state=(globalThis as any)._penState,reveal=state.reveal;
    const outcome=document.querySelector<HTMLElement>(".pen-outcome");
    return{
      type:reveal.type,shot:reveal.shot,keeper:reveal.keeper,byUser:reveal.byUser,
      consistent:reveal.type!=="save"||reveal.shot===reveal.keeper,
      favorable:reveal.type==="goal"?!reveal.byUser:!!reveal.byUser,
      outcomeClass:outcome?.className||"",
      outcomeBackground:outcome?getComputedStyle(outcome).backgroundColor:"",
      success:getComputedStyle(document.documentElement).getPropertyValue("--status-success").trim(),
      risk:getComputedStyle(document.documentElement).getPropertyValue("--status-risk").trim(),
    };
  });
  expect(result.consistent).toBe(true);
  if(result.type==="save")expect(result.shot).toBe(result.keeper);
  expect(result.outcomeClass).toContain(result.favorable?"is-positive":"is-negative");
  if(result.favorable)expect(result.outcomeBackground).toBe("rgb(78, 155, 101)");
  else expect(result.outcomeBackground).toBe("rgb(218, 61, 46)");
  await expect(page.locator(".pen-outcome b")).toContainText(/YOUR SHOT|OPPONENT SHOT|SENİN ŞUTUN|RAKİP ŞUTU/);
  await capture(page,"09-phaser-penalty.png");
});

test("narrow phone penalty controls keep readable one-column actions",async({page},testInfo)=>{
  test.skip(!mobileOnly(testInfo.project.name),"native phone presentation");
  await reset(page);
  await page.setViewportSize({width:360,height:800});
  await page.goto("/?native-game=1&visual=penalties-narrow",{waitUntil:"domcontentloaded"});
  await page.evaluate(async()=>{const game=globalThis as any;game.CopaMobileShell.newRun();await game.quickStart();game._cheatPenaltyLaunch();});
  await expect(page.locator(".pen-modal")).toBeVisible({timeout:15_000});
  await expectSurfaceFit(page,".pen-modal");
  const layout=await page.locator(".pen-dir-grid").evaluate((grid:HTMLElement)=>{
    const buttons=[...grid.querySelectorAll<HTMLElement>(".pen-dir-btn")],rects=buttons.map(button=>button.getBoundingClientRect());
    return{columns:getComputedStyle(grid).gridTemplateColumns.split(" ").length,rows:new Set(rects.map(rect=>Math.round(rect.top))).size,overflow:grid.scrollWidth-grid.clientWidth,minFont:Math.min(...buttons.map(button=>Number.parseFloat(getComputedStyle(button).fontSize)))};
  });
  expect(layout.columns).toBe(1);
  expect(layout.rows).toBe(3);
  expect(layout.overflow).toBeLessThanOrEqual(1);
  expect(layout.minFont).toBeGreaterThanOrEqual(10);
});

test("native run restart returns to the Life and Arena mode choice",async({page},testInfo)=>{
  test.skip(!mobileOnly(testInfo.project.name),"native phone presentation");
  await reset(page);
  await page.goto("/?native-game=1&visual=restart-landing",{waitUntil:"domcontentloaded"});
  await page.evaluate(()=>{const game=globalThis as any;game.CopaMobileShell.newRun();game.restart();});
  await expect(page.locator("#modeGate")).toBeVisible();
  await expect(page.locator("#introSetup")).toBeHidden();
  await expect(page.locator('[data-mode-choice="classic"]')).toBeVisible();
  await expect(page.locator('[data-mode-choice="arena"]')).toBeVisible();
});

test("web preparation board stays inside its modal shell",async({page})=>{
  await reset(page);
  await page.goto("/?autotest=1&groups=1&visual=prep-fit",{waitUntil:"domcontentloaded"});
  await reachDraw(page);
  await page.evaluate(()=>{const game=globalThis as any;game.fastTournamentDraw();game.finishTournamentDraw();game.setCaptain(0);game.closeModal();game.openPreparation();});
  await expect(page.locator(".prep-modal")).toBeVisible();
  await expect(page.locator(".prep-drill")).toHaveCount(7);
  await expectSurfaceFit(page,".prep-modal");
  const fit=await page.locator(".prep-modal").evaluate((panel:HTMLElement)=>{
    const shell=panel.closest(".sheet") as HTMLElement,panelRect=panel.getBoundingClientRect(),shellRect=shell.getBoundingClientRect();
    return{
      panelOverflow:panel.scrollWidth-panel.clientWidth,
      shellOverflow:shell.scrollWidth-shell.clientWidth,
      panelLeft:panelRect.left,
      panelRight:panelRect.right,
      shellLeft:shellRect.left,
      shellRight:shellRect.right
    };
  });
  expect(fit.panelOverflow).toBeLessThanOrEqual(1);
  expect(fit.shellOverflow).toBeLessThanOrEqual(1);
  expect(fit.panelLeft).toBeGreaterThanOrEqual(fit.shellLeft-1);
  expect(fit.panelRight).toBeLessThanOrEqual(fit.shellRight+1);
});

test("match result events keep card consequences on one aligned row",async({page})=>{
  await reset(page);
  await page.setViewportSize({width:430,height:932});
  await page.goto("/?autotest=1&visual=result-events",{waitUntil:"domcontentloaded"});
  await page.evaluate(()=>{
    const game=globalThis as any;
    document.documentElement.dataset.theme="dark";
    (0,eval)("LANG='tr'");
    const events=[
      {m:7,type:"near",home:true,name:"Arda Erdursun"},
      {m:7,type:"red",home:true,name:"Arda Erdursun"},
      {m:20,type:"goal",home:true,name:"Semedo"},
      {m:50,type:"yellow",home:true,name:"Arda Erdursun"},
    ];
    game.showModal(`<div class="tele tele-win"><div class="thead">MAÇ SONUCU</div><div class="tele-body">${game.matchEventsHTML(events)}</div></div>`);
  });
  await expect(page.locator(".tele .goalsum>div")).toHaveCount(4);
  const eventLayout=await page.locator(".tele .goalsum").evaluate((list:HTMLElement)=>{
    const rows=[...list.children].map(row=>(row as HTMLElement).getBoundingClientRect());
    const red=list.querySelector<HTMLElement>(".event-red")!,impact=red.querySelector<HTMLElement>(".event-impact")!;
    const redRect=red.getBoundingClientRect(),impactRect=impact.getBoundingClientRect();
    return{
      maxHeight:Math.max(...rows.map(row=>row.height)),
      impactInside:impactRect.top>=redRect.top&&impactRect.bottom<=redRect.bottom,
      overflow:list.scrollWidth-list.clientWidth,
      impactText:impact.textContent,
      redCardFill:getComputedStyle(red.querySelector<SVGRectElement>(".event-icon rect")!).fill,
    };
  });
  expect(eventLayout.maxHeight).toBeLessThanOrEqual(52);
  expect(eventLayout.impactInside).toBe(true);
  expect(eventLayout.overflow).toBeLessThanOrEqual(1);
  expect(eventLayout.impactText).toContain("−1");
  expect(eventLayout.redCardFill).toBe("rgb(218, 61, 46)");
  await expectSurfaceFit(page,".tele");
  await capture(page,"10-match-result-events.png");
});

test("knockout result CTA names the stage the winner advances to",async({page})=>{
  await reset(page);
  await page.goto("/?autotest=1&visual=knockout-advance-cta",{waitUntil:"domcontentloaded"});
  const labels=await page.evaluate(()=>{
    const game=globalThis as any;
    (0,eval)("LANG='tr'");
    const copy=game.L();
    return{
      quarterfinal:game._knockoutAdvanceLabel("quarterfinal",5,copy),
      semifinal:game._knockoutAdvanceLabel("semifinal",6,copy),
      roundOf16:game._knockoutAdvanceLabel("roundof16",4,copy),
      legacyQuarterfinal:game._knockoutAdvanceLabel("legacy",5,copy),
    };
  });
  expect(labels.quarterfinal).toBe("YARI FİNALE!");
  expect(labels.semifinal).toBe("Finale!");
  expect(labels.roundOf16).toBe("Devam");
  expect(labels.legacyQuarterfinal).toBe("YARI FİNALE!");
});
