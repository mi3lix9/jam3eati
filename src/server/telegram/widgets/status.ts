import type { NotificationLocale } from "@/db/schema"
import type { MemberCircle } from "@/server/member/circles-core"

import { strings } from "../messages"

/**
 * Member status widget (Bot API 10.4). The HTML is fixed per locale; the
 * dynamic data lives in `chat_data` (compact JSON, ≤1024 bytes) and is
 * rendered with textContent. Requests to the bot:
 * - "r:<membershipId>" refresh (bot edits chat_data and the caption)
 * - "p:<membershipId>" pay (bot replies with instructions in the chat)
 */
export const CHAT_DATA_LIMIT = 1024

/** chat_data keys: i membership id, n circle name, s status (0 pending, 1 approved, 2 rejected),
 * m monthly due, c current month, o window open, k duration, od overdue, pe pending payments,
 * pm payable months, po payouts [month, sent][]. */
export interface StatusData {
  i: string
  n: string
  s: 0 | 1 | 2
  m: number
  c: number
  o: 0 | 1
  k: number
  od: number
  pe: number
  pm: number
  po: Array<[number, 0 | 1]>
}

const STATUS_CODE = { pending: 0, approved: 1, rejected: 2 } as const

function truncateBytes(text: string, max: number): string {
  let out = text
  while (Buffer.byteLength(out) > max) out = out.slice(0, -1)
  return out
}

/** chat_data JSON for one membership, shrunk to fit the 1024-byte limit. */
export function statusChatData(mc: MemberCircle): string {
  const data: StatusData = {
    i: mc.membershipId,
    n: truncateBytes(mc.circleName, 60),
    s: STATUS_CODE[mc.membershipStatus],
    m: mc.monthlyDue,
    c: mc.currentMonth,
    o: mc.collectionOpen ? 1 : 0,
    k: mc.durationMonths,
    od: mc.overdueCount,
    pe: mc.pendingCount,
    pm: mc.payableMonths,
    po: mc.payouts
      .filter((p) => p.month !== null)
      .slice(0, 12)
      .map((p) => [p.month as number, p.sentAt ? 1 : 0]),
  }
  let json = JSON.stringify(data)
  while (Buffer.byteLength(json) > CHAT_DATA_LIMIT && data.po.length > 0) {
    data.po.pop()
    json = JSON.stringify(data)
  }
  while (Buffer.byteLength(json) > CHAT_DATA_LIMIT && data.n.length > 1) {
    data.n = data.n.slice(0, -4)
    json = JSON.stringify(data)
  }
  return json
}

/** Plain-text summary: widget caption, and the fallback when widgets fail. */
export function statusSummary(
  mc: MemberCircle,
  locale: NotificationLocale
): string {
  const s = strings(locale)
  const status =
    mc.membershipStatus === "approved"
      ? s.statusApproved
      : mc.membershipStatus === "rejected"
        ? s.statusRejected
        : s.statusPending
  const open = mc.collectionOpen ? s.windowOpen : s.windowClosed
  const month =
    mc.currentMonth < 1
      ? s.collectionNone
      : mc.currentMonth > mc.durationMonths
        ? s.collectionEnded
        : s.collectionMonth(mc.currentMonth, open)
  const assigned = mc.payouts.filter((p) => p.month !== null)
  const payout =
    assigned.length === 0
      ? s.payoutNone
      : assigned
          .map((p) => s.payoutMonth(p.month!, p.sentAt !== null))
          .join("، ")
  return s.summary({
    circle: mc.circleName,
    status,
    due: mc.monthlyDue,
    month,
    overdue: mc.overdueCount,
    pending: mc.pendingCount,
    payout,
  })
}

/** The fixed widget document for a locale (labels embedded as JSON). */
export function statusWidgetHtml(locale: NotificationLocale): string {
  const s = strings(locale)
  const L = {
    dir: locale === "ar" ? "rtl" : "ltr",
    st: [s.statusPending, s.statusApproved, s.statusRejected],
    due: locale === "ar" ? "القسط الشهري" : "Monthly due",
    cur: locale === "ar" ? "التحصيل" : "Collection",
    od: locale === "ar" ? "متأخر" : "Overdue",
    pe: locale === "ar" ? "دفعات معلقة" : "Pending",
    po: locale === "ar" ? "الاستلام" : "Payout",
    cn: s.collectionNone,
    ce: s.collectionEnded,
    mo: locale === "ar" ? "الشهر" : "Month",
    wo: s.windowOpen,
    wc: s.windowClosed,
    pn: s.payoutNone,
    rf: locale === "ar" ? "تحديث" : "Refresh",
    py: s.menuPay,
    sar: locale === "ar" ? "ر.س" : "SAR",
    er: s.generic,
  }
  return `<style>
body{margin:0;padding:var(--tg-text-padding,12px);font:var(--tg-text-font-size,15px)/1.4 system-ui,sans-serif;color:var(--tg-theme-text-color);background:var(--tg-theme-bg-color)}
h3{margin:0 0 4px}
.b{display:inline-block;padding:1px 8px;border-radius:10px;font-size:.8em;background:var(--tg-theme-secondary-bg-color);color:var(--tg-theme-accent-text-color)}
.r{display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid var(--tg-theme-section-separator-color)}
.r span:first-child{color:var(--tg-theme-hint-color)}
.x{color:var(--tg-theme-destructive-text-color)}
.a{display:flex;gap:8px;margin-top:10px}
button{flex:1;padding:8px;border:0;border-radius:8px;font:inherit;background:var(--tg-theme-button-color);color:var(--tg-theme-button-text-color)}
button:disabled{opacity:.5}
#e{color:var(--tg-theme-destructive-text-color);font-size:.85em;min-height:1em}
</style>
<div id="o"></div>
<script>
var W=TelegramWidget,L=${JSON.stringify(L)},o=document.getElementById("o"),busy=false;
function E(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;return e}
function row(k,v,c){var r=E("div","r");r.appendChild(E("span","",k));r.appendChild(E("span",c||"",v));o.appendChild(r)}
function ask(q,d){if(busy)return;busy=true;go();W.request(q+":"+d.i).then(function(){busy=false;go()},function(e){busy=false;go();document.getElementById("e").textContent=L.er+" ("+e.code+")"})}

function go(){
var d={};try{d=JSON.parse(W.chatData)||{}}catch(x){}
document.documentElement.dir=L.dir;o.textContent="";
if(!d.i)return;
var h=E("h3","",d.n);o.appendChild(h);o.appendChild(E("span","b",L.st[d.s]));
row(L.due,d.m+" "+L.sar);
var c=d.c<1?L.cn:d.c>d.k?L.ce:L.mo+" "+d.c+" ("+(d.o?L.wo:L.wc)+")";
row(L.cur,c);
row(L.od,String(d.od),d.od?"x":"");
row(L.pe,String(d.pe));
var p=(d.po||[]).map(function(a){return a[0]+(a[1]?" ✓":"")}).join(", ");
row(L.po,p||L.pn);
var a=E("div","a"),r=E("button","",L.rf);r.disabled=busy;r.onclick=function(){ask("r",d)};a.appendChild(r);
if(d.pm>0){var y=E("button","",L.py);y.disabled=busy;y.onclick=function(){ask("p",d)};a.appendChild(y)}
o.appendChild(a);o.appendChild(E("div","","")).id="e"}
W.onEvent("chatDataChanged",go);go();
</script>`
}
