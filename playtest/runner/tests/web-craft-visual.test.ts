import {expect,test} from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const output=path.resolve(__dirname,"../../../outputs/ui-visuals/web-craft");

test.beforeEach(async({page})=>{
  await page.addInitScript(()=>{localStorage.clear();sessionStorage.clear();});
  await page.goto(`/?arena-visual-qa=1&mode-gate-qa=${Date.now()}`,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>[...document.styleSheets].some(sheet=>sheet.href?.includes("/webOnly.css")));
  await expect(page.locator("#modeGate")).toBeVisible();
});

test("web mode gate uses real gameplay as its visual moment",async({page},testInfo)=>{
  fs.mkdirSync(output,{recursive:true});
  const audit=await page.evaluate(()=>{
    const gate=document.querySelector<HTMLElement>("#modeGate")!;
    const life=document.querySelector<HTMLElement>(".mode-card-classic")!;
    const atmosphere=document.querySelector<HTMLElement>(".mode-gate-atmosphere")!;
    const phone=document.querySelector<HTMLElement>(".mode-gate-phone");
    return{
      pageOverflow:document.documentElement.scrollWidth-innerWidth,
      gateOverflow:gate.scrollWidth-gate.clientWidth,
      productVisual:getComputedStyle(life,"::before").backgroundImage,
      atmosphere:getComputedStyle(atmosphere).display,
      phoneAnimation:phone?getComputedStyle(phone).animationName:"none",
    };
  });
  expect(audit.pageOverflow).toBeLessThanOrEqual(1);
  expect(audit.gateOverflow).toBeLessThanOrEqual(1);
  expect(audit.productVisual).toContain("draft-current.png");
  expect(audit.atmosphere).toBe("none");
  expect(audit.phoneAnimation).toBe("none");
  await page.screenshot({path:path.join(output,`mode-gate-${testInfo.project.name}.png`),fullPage:true});
});
