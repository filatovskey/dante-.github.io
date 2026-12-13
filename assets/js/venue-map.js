/* Official Yandex Maps JS API 2.1. No invented locations, no framework. */
(() => {
  'use strict';
  const root = document.querySelector('#venues-content');
  const config = window.USPEH_MAP;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const normal = value => String(value).toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/[^а-яa-z0-9]+/g,' ').trim();
  const phoneLink = phone => `tel:+7${phone.replace(/\D/g,'').slice(-10)}`;
  const records = window.USPEH_VENUES.flatMap((place,p) => place.groups.flatMap((group,g) => (group.locations.length ? group.locations : ['Место занятий уточните у тренера']).map((name,l) => ({
    id:`venue-${p}-${g}-${l}`, place:place.place, placeIndex:p, name, trainers:group.trainers, phones:group.phones,
    knownAddress:!!group.locations.length, status:'pending', marker:null,
  }))));
  let map, clusterer, selected, activeSearch='', booted=false;
  root.innerHTML = `<div class="venue-finder"><div class="venue-map" id="venue-map" aria-label="Карта тренировочных залов"></div><div class="venue-map-placeholder"><span aria-hidden="true">道</span><h3>ВАШ ПУТЬ НАЧИНАЕТСЯ РЯДОМ</h3><p>Выберите населённый пункт в списке и свяжитесь с тренером.</p></div><button class="venue-panel-toggle" type="button" aria-controls="venue-panel" aria-expanded="true">Найти свой зал <span aria-hidden="true">☰</span></button><aside class="venue-panel is-open" id="venue-panel" aria-label="Поиск тренировочных залов"><div class="venue-panel-head"><h3>НАЙТИ СВОЙ ЗАЛ</h3><button type="button" class="venue-panel-close" aria-label="Свернуть список залов">×</button></div><label class="venue-search-label" for="venue-search">Населённый пункт, школа или тренер</label><input type="search" id="venue-search" placeholder="Например, Кропоткин" autocomplete="off"><p class="venue-search-status" role="status"></p><div class="venue-results"></div></aside></div><p class="venue-map-status" role="status">Список и контакты доступны без загрузки карты.</p>`;
  const panel = root.querySelector('.venue-panel'), toggle=root.querySelector('.venue-panel-toggle');
  const ribbon=document.createElement('div');ribbon.className='venue-map-ribbon';
  ribbon.innerHTML='<span class="venue-map-kicker">УСПЕХ / ГЕОГРАФИЯ ТРЕНИРОВОК</span><span>8 населённых пунктов и районов · контакты тренеров</span><span class="venue-map-help">Выберите место в списке → найдите свой зал</span>';
  root.prepend(ribbon);
  const results=root.querySelector('.venue-results'), status=root.querySelector('.venue-map-status');
  const statusText = record => record.status==='located' ? 'Показать на карте ↗' : record.status==='loading' ? 'Проверяем адрес…' : record.status==='error' ? 'Геокодер недоступен · контакт ниже' : 'Адрес требует уточнения';
  function openPanel(open, focus=false) {
    panel.classList.toggle('is-open',open); panel.inert=!open;
    toggle.setAttribute('aria-expanded',open);
    if (focus) (open ? root.querySelector('#venue-search') : toggle).focus();
    setTimeout(()=>map?.container.fitToViewport(),260);
  }
  toggle.addEventListener('click',()=>openPanel(!panel.classList.contains('is-open'),true));
  root.querySelector('.venue-panel-close').addEventListener('click',()=>openPanel(false,true));
  panel.addEventListener('keydown',e=>{if(e.key==='Escape') openPanel(false,true);});
  function matches(record) { return !activeSearch || normal([record.place,record.name,...record.trainers].join(' ')).includes(activeSearch); }
  function renderList() {
    const openPlaces = new Set([...results.querySelectorAll('details[open]')].map(el=>Number(el.dataset.place)));
    const filtered=records.filter(matches);
    root.querySelector('.venue-search-status').textContent=`Найдено мест: ${filtered.length}`;
    results.innerHTML=window.USPEH_VENUES.map((place,p)=>{
      const list=filtered.filter(r=>r.placeIndex===p);
      if(!list.length) return '';
      return `<details class="venue-accordion" data-place="${p}" ${activeSearch || openPlaces.has(p) || list.some(r=>r.id===selected) ? 'open' : ''}><summary>${esc(place.place)}<span>${list.length} +</span></summary><div>${list.map(r=>`<article class="venue-result ${selected===r.id?'is-selected':''}" data-venue="${r.id}"><button type="button" class="venue-select" data-select="${r.id}" aria-pressed="${selected===r.id}"><span class="venue-result-place">${esc(r.place)}</span><strong>${esc(r.name)}</strong><span class="venue-result-trainers">${r.trainers.map(esc).join(' · ')}</span><span class="venue-location-state">${statusText(r)}</span></button><div class="venue-result-phones">${r.phones.map((phone,i)=>`<a href="${phoneLink(phone)}">${esc(phone)}${i?' <small>Доп. контакт</small>':''}</a>`).join('')}</div><small class="venue-record-id">${r.id}</small></article>`).join('')}</div></details>`;
    }).join('') || '<p class="venue-no-results">Ничего не найдено. Попробуйте другое название или фамилию.</p>';
  }
  function updateMarkers() {
    if(!clusterer) return;
    clusterer.removeAll(); clusterer.add(records.filter(r=>r.marker&&matches(r)).map(r=>r.marker));
  }
  let movement=0;
  async function showOnMap(record) {
    if(!record.marker || !map)return;
    const current=++movement;
    // Do not let the list obscure the selected point, especially on phones.
    openPanel(false);
    try {
      await map.setCenter(record.marker.geometry.getCoordinates(),16,{duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:450});
      if(current!==movement || selected!==record.id)return;
      // Cluster membership is recalculated AFTER the camera animation.
      const state=clusterer.getObjectState(record.marker);
      if(state.isClustered) {
        state.cluster.state.set('activeObject',record.marker);
        await state.cluster.balloon.open();
      } else await record.marker.balloon.open();
      status.textContent=`${record.place} · ${record.name}. Контакты тренера — в окне на карте и в списке.`;
    } catch {
      if(selected===record.id) status.textContent='Не удалось показать выбранный зал. Попробуйте выбрать его ещё раз.';
    }
  }
  function select(record, fromMarker=false) {
    selected=record.id;
    // A marker may be reached after clearing a filter or by a cluster balloon.
    if(!matches(record)) { activeSearch='';root.querySelector('#venue-search').value='';updateMarkers(); }
    records.forEach(r=>r.marker?.options.set('preset',r.id===selected?'islands#redDotIcon':'islands#grayDotIcon'));
    renderList();openPanel(true);
    const article=results.querySelector(`[data-venue="${record.id}"]`);
    if(fromMarker && article) {
      // Scroll only the panel, never jump the document away from the map.
      const top=article.getBoundingClientRect().top-results.getBoundingClientRect().top+results.scrollTop;
      results.scrollTo({top:Math.max(0,top-10),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    }
    if(record.marker && map && !fromMarker) showOnMap(record);
    if(!record.marker) status.textContent=record.status==='pending'||record.status==='loading'
      ? `${record.name}: загружаем расположение. Карта покажет выбранный зал после проверки адреса.`
      : record.status==='error' ? `${record.name}: Яндекс не вернул координаты. Проверьте активацию ключа для JavaScript API и Геокодера и ограничения домена. Приблизить карту без точного адреса нельзя.`
      : `${record.place}, ${record.name}: точное расположение не подтверждено. Свяжитесь с тренером по телефону в карточке.`;
  }
  results.addEventListener('click',e=>{const b=e.target.closest('[data-select]');if(b)select(records.find(r=>r.id===b.dataset.select));});
  root.querySelector('#venue-search').addEventListener('input',e=>{activeSearch=normal(e.target.value);renderList();updateMarkers();});
  renderList();
  function validCoordinates(value) {return Array.isArray(value)&&value.length===2&&value.every(Number.isFinite)&&Math.abs(value[0])<=90&&Math.abs(value[1])<=180;}
  function addMarker(record,coordinates) {
    record.status='located';
    record.marker=new ymaps.Placemark(coordinates,{
      hintContent:esc(record.name),balloonContentHeader:esc(record.name),
      balloonContentBody:`<div class="venue-balloon"><p>${esc(record.place)}</p><p>${record.trainers.map(esc).join('<br>')}</p>${record.phones.map(p=>`<a href="${phoneLink(p)}">${esc(p)}</a>`).join('<br>')}</div>`,
    },{preset:'islands#grayDotIcon'});
    record.marker.events.add('click',()=>select(record,true));
    record.marker.events.add('balloonopen',()=>{if(selected!==record.id)select(record,true);});
  }
  // Conservative match: never use a settlement/street centre as a gym marker.
  function exactMatch(record,geo) {
    const meta=geo.properties.get('metaDataProperty.GeocoderMetaData');
    if(!meta || meta.precision!=='exact') return false;
    const address=normal(geo.getAddressLine());
    const locality=normal(record.place.replace(/^(Город|Станица)\s+/i,''));
    if(!address.includes(locality)) return false;
    if(/Ленина,\s*213/i.test(record.name)) return meta.kind==='house' && /ленина/.test(address) && /\b213\b/.test(address);
    const number=record.name.match(/СОШ №\s*(\d+)/i)?.[1];
    const name=normal(geo.properties.get('name')||'');
    if(number) return /школ|сош/.test(name) && new RegExp(`(?:^| )${number}(?: |$)`).test(name);
    if(record.name.includes('Прометей')) return name.includes('прометей');
    return false; // A microdistrict is not a precise building.
  }
  async function locate(record) {
    const override=config.overrides[record.id]||{};
    if(override.verified===true&&validCoordinates(override.coordinates)) {addMarker(record,override.coordinates);return;}
    if(!record.knownAddress&&!override.geocodeQuery) {record.status='unresolved';return;}
    record.status='loading';
    try {
      const query=override.geocodeQuery||`${config.region}, ${record.place}, ${record.name}`;
      const response=await ymaps.geocode(query,{results:1});
      const object=response.geoObjects.get(0);
      if(object && exactMatch(record,object)) addMarker(record,object.geometry.getCoordinates());
      else record.status='unresolved';
    } catch {record.status='error';}
  }
  async function initMap() {
    try {
      await new Promise((resolve,reject)=>{
        let done=false;
        const finish=(fn,value)=>{if(done)return;done=true;clearTimeout(timer);fn(value);};
        const timer=setTimeout(()=>finish(reject,new Error('timeout')),20000);
        const script=document.createElement('script');
        script.src=`https://api-maps.yandex.ru/2.1/?apikey=${encodeURIComponent(config.apiKey)}&lang=ru_RU`;
        script.onerror=()=>finish(reject,new Error('network'));
        script.onload=()=>{if(!window.ymaps)return finish(reject,new Error('api'));ymaps.ready(()=>finish(resolve));};
        document.head.append(script);
      });
      map=new ymaps.Map('venue-map',{center:[45,39],zoom:7,controls:['zoomControl']},{suppressMapOpenBlock:false,balloonMaxWidth:300});
      map.controls.get('zoomControl').options.set({position:{right:16,top:80},size:'small'});
      // Initial centre is a regional overview, not a venue coordinate.
      map.behaviors.disable('scrollZoom');
      clusterer=new ymaps.Clusterer({preset:'islands#redClusterIcons',groupByCoordinates:true,clusterDisableClickZoom:true,clusterOpenBalloonOnClick:true});
      map.geoObjects.add(clusterer);
      root.querySelector('.venue-map-placeholder').hidden=true;
      root.querySelector('.venue-finder').classList.add('map-ready');
      status.textContent='Проверяем точные адреса через геокодер Яндекса…';
      for(const record of records){
        await locate(record);updateMarkers();renderList();
        if(selected===record.id && record.marker) showOnMap(record);
      }
      const count=records.filter(r=>r.marker).length;
      const errors=records.filter(r=>r.status==='error').length;
      status.textContent=errors ? `Карта загружена. Геокодер Яндекса отклонил ${errors} запросов адресов: проверьте подключение Геокодера к ключу, ограничения домена и квоту. Подтверждённых точек: ${count}. Все контакты доступны в списке.` : `На карте: ${count} из ${records.length} мест. Остальные требуют уточнения адреса. Контакты всех тренеров доступны в списке.`;
      // An automatic overview must never undo a visitor's selected camera position.
      if(!selected && clusterer.getGeoObjects().length) await map.setBounds(clusterer.getBounds(),{checkZoomRange:true,zoomMargin:60});
      if(selected) select(records.find(r=>r.id===selected));
      renderList();
    } catch {
      status.textContent='Яндекс Карты не загрузились. Проверьте ключ, ограничения домена и подключение. Все контакты доступны в списке.';
    }
  }
  function boot() {
    if(booted)return;booted=true;
    if(!config.apiKey.trim()) {status.textContent='Для интерактивной карты требуется ключ Яндекс Карт в data/map.js. Выберите зал в списке; непроверенные адреса не отмечаются случайными маркерами.';return;}
    initMap();
  }
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){boot();observer.disconnect();}},{rootMargin:'250px'});
  observer.observe(root);
})();
