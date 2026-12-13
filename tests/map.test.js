import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
test('конфигурация карты поддерживает браузерный ключ без вымышленных координат',()=>{
  const context={window:{}};
  vm.runInNewContext(fs.readFileSync(new URL('../data/map.js',import.meta.url),'utf8'),context);
  assert.equal(typeof context.window.USPEH_MAP.apiKey,'string');
  assert.equal(Object.keys(context.window.USPEH_MAP.overrides).length,0);
});
test('карта использует официальный API и консервативную проверку геокодирования',()=>{
  const js=fs.readFileSync(new URL('../assets/js/venue-map.js',import.meta.url),'utf8');
  assert.match(js,/api-maps.yandex.ru\/2.1/);
  assert.match(js,/ymaps.geocode/);
  assert.match(js,/meta.precision!==\'exact\'/);
  assert.match(js,/groupByCoordinates:true/);
  assert.match(js,/Адрес требует уточнения/);
});
test('выбор зала дожидается приближения и не сбрасывается общим обзором',()=>{
  const js=fs.readFileSync(new URL('../assets/js/venue-map.js',import.meta.url),'utf8');
  assert.match(js,/await map.setCenter/);
  assert.match(js,/if\(!selected && clusterer.getGeoObjects\(\).length\)/);
  assert.match(js,/if\(selected===record.id && record.marker\) showOnMap\(record\)/);
  assert.ok(js.indexOf('await map.setCenter') < js.indexOf('const state=clusterer.getObjectState'));
});
