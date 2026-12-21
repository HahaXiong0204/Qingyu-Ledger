'use strict';
const paths={
 tag:'<path d="M3 4a1 1 0 0 1 1-1h8l9 9-9 9-9-9z"/><circle cx="8" cy="8" r="1.25"/>',
 cup:'<path d="M3 9h14v5a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6zM17 10h1a3 3 0 0 1 0 6h-1M6 3v2m4-3v3m4-2v2"/>',
 paw:'<ellipse cx="5" cy="9.5" rx="1.8" ry="2.4"/><ellipse cx="19" cy="9.5" rx="1.8" ry="2.4"/><ellipse cx="9.5" cy="5" rx="1.7" ry="2.4"/><ellipse cx="14.5" cy="5" rx="1.7" ry="2.4"/><path d="M12 10c-2 0-3 2-5 4s-3 7 1.5 7c1.5 0 2.3-.9 3.5-.9s2 .9 3.5.9c4.5 0 3.5-5 1.5-7s-3-4-5-4Z"/>',
 sport:'<path d="m4 12 8 8m0-16 8 8M9 15l6-6M2 15l7 7m6-20 7 7M4 20l2-2M18 6l2-2"/>',
 shirt:'<path d="m9 3-6 3-1 6 4 1v8h12v-8l4-1-1-6-6-3a3 3 0 0 1-6 0Z"/>',
 settings:'<path d="M10 2h4l.6 2.5 2.2 1.2 2.4-.7 2 3.4-1.9 1.8v3.4l1.9 1.9-2 3.5-2.6-.7-2.1 1.2L14 22h-4l-.6-2.5-2.2-1.2-2.4.7-2-3.5 1.9-1.9v-3.3L2.8 8.4l2-3.4 2.4.7 2.2-1.2z"/><circle cx="12" cy="12" r="3.35"/>',
 paste:'<rect x="8.5" y="2.5" width="7" height="4" rx="1.6"/><path d="M8 4.5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-13a2 2 0 0 0-2-2h-2M8 11h8m-8 5h5"/>',
 logo:'<path fill="#0A8876" stroke="none" d="M11 1 3 16h8zm2 4v11h8zM1 18q11 2 22 0l-4 4H5z"/><circle cx="18.5" cy="4" r="2.6" fill="#ffab50" stroke="none"/>',
 eye:'<path d="M2 12Q12-2 22 12 12 26 2 12z"/><circle cx="12" cy="12" r="3"/>',
 hide:'<path d="m3 3 18 18M4.5 8.8 2 12q5 7 13 6M9 6q7-2 13 6l-2 3"/>',
 search:'<circle cx="10.7" cy="10.7" r="7.6"/><path d="m16.5 16.5 5 5"/>',
 date:'<rect x="3" y="5" width="18" height="16" rx="4"/><path d="M7.5 3v4m9-4v4M3 10h18m-13 5h2m4 0h2"/>',
 down:'<path d="m6 9 6 6 6-6"/>',next:'<path d="m9 6 6 6-6 6"/>',prev:'<path d="m15 6-6 6 6 6"/>',
 close:'<path d="m6 6 12 12M18 6 6 18"/>',add:'<path d="M4 12h16M12 4v16"/>',tick:'<path d="m4 12 5 5L20 6"/>',
 auto:'<path d="M14 2 4 14h7l-1 8 10-12h-7z"/>',
 book:'<rect x="4" y="3.5" width="16" height="17" rx="3"/><path d="M8 4v16m4-12h4m-4 4h3"/>',
 chart:'<path d="M21 14a9 9 0 1 1-11-11v11zM14 2.7a8.5 8.5 0 0 1 7.3 7.3H14z"/>',
 person:'<circle cx="12" cy="7.5" r="4.2"/><path d="M4 21a8 7 0 0 1 16 0"/>',
 pending:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
 export:'<path d="M12 2v13m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4"/>',
 bell:'<path d="M5 10q0-7 7-7t7 7l2 7H3zM10 20q2 3 4 0"/>',
 lock:'<rect x="4" y="10" width="16" height="12" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 5v2"/>',
 edit:'<path d="m4 16 13-13 4 4-13 13-5 1zM14 6l4 4"/>',
 scan:'<path d="M3 8V5q0-2 2-2h3m8 0h3q2 0 2 2v3m0 8v3q0 2-2 2h-3m-8 0H5q-2 0-2-2v-3M2 12h20M8 8h8M8 16h4"/>',
 receipt:'<path d="M5 21V3l4 2 3-2 3 2 4-2v18l-4-2-3 2-3-2zM9 10h6m-6 4h4"/>',
 wallet:'<rect x="2.5" y="6" rx="3" width="19" height="15"/><path d="M21 11h-6a2.5 2.5 0 1 0 0 5h6M4 6l12-4 1.5 4"/>',
 card:'<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M3 10h18M6 15h3"/>',
 help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 5 2c-2 1-2 1-2 3m0 3h.01"/>',
 food:'<path d="M3 4v5q0 3 3.5 3T10 9V4M6.5 4v17M19 21V3q-5 3-5 10h5"/>',
 shop:'<path d="M5 8h14l2 13H3zM9 11V6a3 3 0 0 1 6 0v5"/>',
 car:'<path d="m4 10 2-6h12l2 6M3 11q9-2 18 0v7H3zM5 18v2m14-2v2M6 14h2m8 0h2"/>',
 home:'<path d="M2 11 12 3l10 8m-17-2v12h5v-6h4v6h5V9"/>',
 movie:'<rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 5 3-5 3z"/>',
 medical:'<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
 gift:'<rect x="2.5" y="8" width="19" height="5" rx="1"/><path d="M5 13v8h14v-8M12 8v13m0-13q-1-7-5-5c-4 2 0 5 5 5q1-7 5-5c4 2 0 5-5 5"/>',
 plane:'<path d="m2 10 20-8-8 20-3-9zM11 13 22 2"/>',
 phone:'<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
 salary:'<rect x="2" y="7" width="20" height="13" rx="3"/><path d="M8 7V4h8v3M3 12q9 3 18 0m-9 0v3"/>',
 trend:'<path d="m3 17 7-7 4 4 7-8m-6 0h6v6"/>',
 arrows:'<path d="M3 8h17l-5-5m6 13H4l5 5"/>',
 refund:'<path d="m9 3-6 6 6 6M3 9h11a6 6 0 0 1 0 12h-2"/>',
 more:'<circle cx="12" cy="12" r="9"/><path stroke-width="2.6" d="M8 12h.01m4 0h.01m4 0h.01"/>'
};
function icon(name,size=20) {
 return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${paths[name]||paths.more}</svg>`;
}
const categoryIcon = {
 餐饮:['food','#D88327','#FFF1D9'],购物:['shop','#E97668','#FFECE8'],交通:['car','#437CD0','#E8F1FF'],
 居家:['home','#8970C6','#F0EBFF'],娱乐:['movie','#CA6195','#FDEAF5'],医疗:['medical','#D5675C','#FDECE8'],
 学习:['book','#5A8CCA','#E5F4FE'],人情:['gift','#CE726D','#FFE9E5'],旅行:['plane','#199AAD','#E6F7F9'],
 通讯:['phone','#717CD5','#EAEDFF'],其他:['more','#73848B','#EDF2F4'],工资:['salary'],奖金:['gift'],
 理财:['trend'],收款:['wallet'],退款:['refund'],红包:['gift','#E97668','#FFECE8'],转账:['arrows'],还款:['card'],
 待确认:['pending','#B97A1A','#FFF3D9']
};
const customIcons={
 tag:['标签','#09836E','#E0F5EE'],cup:['咖啡','#AE6E40','#FCECDD'],paw:['宠物','#CC6A58','#FFECE8'],
 sport:['运动','#397ACA','#E7F1FF'],shirt:['衣物','#9664B8','#F2E8FB'],
 food:['餐饮','#D88327','#FFF1D9'],shop:['购物','#E97668','#FFECE8'],home:['居家','#8970C6','#F0EBFF'],
 car:['出行','#437CD0','#E8F1FF'],movie:['影音','#CA6195','#FDEAF5'],
 book:['学习','#5A8CCA','#E5F4FE'],plane:['旅行','#199AAD','#E6F7F9'],gift:['礼物','#CE726D','#FFE9E5'],
 wallet:['钱包','#09836E','#E0F5EE'],trend:['理财','#5577BA','#EAF1FF']
};
function customBadge(kind,size=21){
 const [,fg,bg]=customIcons[kind];
 return `<span class="badge" style="color:${fg};background:${bg}">${icon(kind,size)}</span>`;
}
function badge(cat,type,size=21){
 const custom=cat&&(cfg.customCategories||[]).find(c=>c.type===type&&c.name===cat);
 if(custom&&Object.prototype.hasOwnProperty.call(customIcons,custom.icon))return customBadge(custom.icon,size);
 const label=cat||'待确认';
 const [kind,fg='#0B9075',bg='#DDF6EC']=Object.prototype.hasOwnProperty.call(categoryIcon,label)?categoryIcon[label]:categoryIcon.其他;
 return `<span class="badge" style="color:${fg};background:${bg}">${icon(kind,size)}</span>`;
}
