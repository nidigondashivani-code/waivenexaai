import {cleanup,render,screen,fireEvent,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {CurrencyProvider,CurrencySelector,displayPrice,useCurrency} from "@/currency";
vi.mock("@/shared/controllers/router",()=>({usePathname:()=>"/"}));
const settings={base:"INR",enabled:["INR","USD","JPY"],prices:{"JPY.starter.yearly":12000}};
const fx={rates:{USD:1,JPY:150,INR:80},updated:1};
afterEach(()=>{cleanup();vi.unstubAllGlobals();localStorage.clear()});
it("uses fixed, catalog and estimated prices with currency precision",()=>{
  expect(displayPrice("JPY",settings,{},fx,"starter","yearly",120,"USD",12)).toBe("¥1,000");
  expect(displayPrice("JPY",settings,{},fx,"starter","monthly",10,"USD")).toBe("≈ ¥1,500");
  expect(displayPrice("INR",settings,{},fx,"marketing-starter","monthly",10,"USD")).toBe("₹800.00");
  expect(displayPrice("INR",settings,{},fx,"marketing-growth","yearly",120,"USD",12)).toBe("₹800.00");
  expect(displayPrice("INR",settings,{starter:{INR:{monthly:199900,yearly:1999000}}},null,"starter","monthly",29,"USD")).toBe("₹1,999.00");
  expect(displayPrice("JPY",settings,{},null,"starter","monthly",10,"USD")).toBe("—");
});
function Output(){return <output>{useCurrency().price("starter","monthly",10,"USD")}</output>}
function mount(){
  const client=new QueryClient({defaultOptions:{queries:{staleTime:Infinity}}});
  client.setQueryData(["display-pricing"],{settings,catalog:{},version:1});
  client.setQueryData(["display-rates"],{fx});
  return render(<QueryClientProvider client={client}><CurrencyProvider><CurrencySelector/><Output/></CurrencyProvider></QueryClientProvider>);
}
it.each([320,768,1440])("switches with keyboard and persists at %i px",async width=>{
  vi.stubGlobal("innerWidth",width);
  const view=mount();
  expect(screen.getByText("≈ ₹800.00")).toBeTruthy();
  const trigger=screen.getByRole("button");
  fireEvent.click(trigger);
  fireEvent.keyDown(document.activeElement!,{key:"ArrowDown"});
  fireEvent.click(document.activeElement!);
  await waitFor(()=>expect(screen.getByText("$10.00")).toBeTruthy());
  view.unmount();
  mount();
  expect(screen.getByText("$10.00")).toBeTruthy();
  const button=screen.getByRole("button");
  fireEvent.click(button);
  fireEvent.keyDown(document.activeElement!,{key:"Escape"});
  expect(button.getAttribute("aria-expanded")).toBe("false");
});
