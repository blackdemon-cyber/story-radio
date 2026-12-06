const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {SR_ROUTES,srRouteVisible,srSearchBooks,createStoryNavigation}=require('../reader/navigation.js');
test('navigation visits every route, tracks back and rejects unknown routes',()=>{
 const nav=createStoryNavigation();assert.equal(nav.current(),'home');
 for(const route of Object.keys(SR_ROUTES)){assert.ok(nav.go(route));assert.equal(nav.current(),route);}
 assert.equal(nav.go('bad'),false);assert.equal(nav.back(),'account');assert.equal(nav.back(),'settings');
});
test('route screens use exact token matching',()=>{
 assert.ok(srRouteVisible('write voices','voices'));assert.ok(!srRouteVisible('write voices','listen'));assert.ok(!srRouteVisible('voices','voice'));
});
test('discover title search works with accents, case and multiple terms',()=>{
 const rows=[{title:'Café Stories'},{title:'Night Radio'},{title:'Other café'}];
 assert.deepEqual(srSearchBooks(rows,'CAFE stories'),[rows[0]]);assert.equal(srSearchBooks(rows,'').length,3);assert.equal(srSearchBooks(rows,'missing').length,0);
});
test('every navigation route has a screen and a button in the real reader',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../reader/index.html'),'utf8');
 const routes=[...html.matchAll(/data-sr-route="([^"]+)"/g)].map(x=>x[1]);
 assert.deepEqual(new Set(routes),new Set(Object.keys(SR_ROUTES)));
 const screens=[...html.matchAll(/data-sr-screen="([^"]+)"/g)].flatMap(x=>x[1].split(/\s+/));
 for(const route of routes)assert.ok(screens.includes(route),route);
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);assert.equal(ids.length,new Set(ids).size);
});
