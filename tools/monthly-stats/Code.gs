/**
 * 一問一答アプリ（ichimon-nako358）の数字を、毎月このスプレッドシートに記録するプログラム
 *
 * ・Firebase のデータベース（Firestore）を、あなたの Google アカウントの権限で読みます
 *   （Firebase プロジェクトの持ち主のアカウントで動かしてください）
 * ・毎月1日の深夜1時ごろに、前の月の数字を「記録」シートに書き込みます
 * ・Google フォームの回答をこのスプレッドシートにつないでおくと、「届いた意見」も数えます
 *
 * 使い方：最初に一度だけ、上のメニューで「setup」を選んで「実行」を押す
 * 今すぐ今月の数字を記録したいときは「recordNow」を実行する
 */
const PROJECT_ID = 'ichimon-nako358';
const SHEET_NAME = '記録';
const HEAD = ['月', '登録者数', '1週間後も使っている人', '公開中の問題集', '問題の数（全体）', '増えた人数', '届いた意見', '主な声', '直したこと', 'メモ'];
const DAY = 24 * 60 * 60 * 1000;

// 最初に一度だけ実行：表を用意して、今月の数字を記録し、毎月の自動記録を設定する
function setup() {
  sheet_();
  recordNow();
  for (const t of ScriptApp.getProjectTriggers()) {
    if (t.getHandlerFunction() === 'recordLastMonth') ScriptApp.deleteTrigger(t);
  }
  ScriptApp.newTrigger('recordLastMonth').timeBased().onMonthDay(1).atHour(1).create();
  SpreadsheetApp.getActive().toast('設定しました。毎月1日の深夜に、前の月の数字を自動で記録します。', '一問一答', 8);
}

// 今月の行に、今の数字を書き込む（同じ月にもう一度実行すると、数字が新しくなる）
function recordNow() {
  record_(new Date());
}

// 毎月1日に自動で動く：前の月の行に、月末時点の数字を書き込む
function recordLastMonth() {
  const d = new Date();
  d.setDate(0); // 前の月の最終日
  record_(d);
}

function record_(monthDate) {
  const sh = sheet_();
  const y = monthDate.getFullYear(), m = monthDate.getMonth();
  const label = Utilities.formatDate(new Date(y, m, 1), 'Asia/Tokyo', 'yyyy-MM');
  const now = Date.now();

  // 使った人ごとの記録（stats）：はじめて使った時刻・最後に使った時刻・問題の数
  const users = runQuery_('stats').map(f => ({
    first: tms_(f.first), last: tms_(f.last), q: Number((f.q && (f.q.integerValue || f.q.doubleValue)) || 0)
  }));
  const old = users.filter(u => u.first && u.first <= now - 7 * DAY);
  const retained = old.filter(u => u.last >= u.first + 7 * DAY).length;
  const totalQ = users.reduce((n, u) => n + u.q, 0);
  const pub = countDocs_('public');
  const opinions = countForm_(y, m);

  // その月の行を探す（なければ足す）
  const last = sh.getLastRow();
  const months = last > 1 ? sh.getRange(2, 1, last - 1, 1).getDisplayValues().map(r => r[0]) : [];
  let row = months.indexOf(label) + 2;
  if (row < 2) row = last + 1;
  const prev = row > 2 ? Number(sh.getRange(row - 1, 2).getValue()) : NaN;
  const grow = isNaN(prev) || prev === 0 && row === 2 ? '' : users.length - prev;

  sh.getRange(row, 1).setNumberFormat('@').setValue(label);
  sh.getRange(row, 2, 1, 6).setValues([[users.length, retained, pub, totalQ, grow, opinions === null ? '' : opinions]]);
  // 主な声・直したこと・メモ（H〜J列）は、手で書く欄なのでさわらない
}

// 表がなければ作る
function sheet_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME, 0);
    sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold').setBackground('#f3f3f3');
    sh.setFrozenRows(1);
    sh.setColumnWidths(8, 3, 260);
  }
  return sh;
}

// Firestore の1つのコレクションを全部読む（中身の fields だけを返す）
function runQuery_(collectionId) {
  const res = fs_(':runQuery', { structuredQuery: { from: [{ collectionId }] } });
  return res.filter(r => r.document).map(r => r.document.fields || {});
}

// Firestore の1つのコレクションの文書の数を数える
function countDocs_(collectionId) {
  const res = fs_(':runAggregationQuery', {
    structuredAggregationQuery: {
      structuredQuery: { from: [{ collectionId }] },
      aggregations: [{ alias: 'n', count: {} }]
    }
  });
  const r = res.find(x => x.result);
  return r ? Number(r.result.aggregateFields.n.integerValue) : 0;
}

function fs_(path, body) {
  const url = 'https://firestore.googleapis.com/v1/projects/' + PROJECT_ID + '/databases/(default)/documents' + path;
  const r = UrlFetchApp.fetch(url, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(body), muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'x-goog-user-project': PROJECT_ID }
  });
  if (r.getResponseCode() !== 200) throw new Error('Firestore を読めませんでした（' + r.getResponseCode() + '）：' + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText());
}

// Firestore の時刻をミリ秒に直す
function tms_(v) {
  if (!v) return 0;
  if (v.timestampValue) return new Date(v.timestampValue).getTime();
  if (v.integerValue) return Number(v.integerValue);
  if (v.doubleValue) return Number(v.doubleValue);
  return 0;
}

// Google フォームの回答（このスプレッドシートにつないだ「フォームの回答」シート）から、その月に届いた件数を数える
// つないでいなければ null（表には何も書かない）
function countForm_(y, m) {
  const sh = SpreadsheetApp.getActive().getSheets().find(s => /^フォームの回答|^Form Responses/.test(s.getName()));
  if (!sh || sh.getLastRow() < 2) return sh ? 0 : null;
  const ts = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(r => r[0]);
  return ts.filter(t => t instanceof Date && t.getFullYear() === y && t.getMonth() === m).length;
}
