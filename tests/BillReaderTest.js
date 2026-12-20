'use strict';

// Synthetic, local fixtures. Run with node tests/BillReaderTest.js (Node 22+).
const assert=require('node:assert/strict');
const {deflateRawSync,crc32}=require('node:zlib');
const BillReader=require('../app/src/main/assets/bill-reader.js');
const read=(content,name='账单.csv')=>BillReader.read(new File([content],name));
const wx='交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注';
const ali='交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注,';
function archive(files,method=8) {
  const chunks=[],metadata=[];
  let offset=0;
  for(const [key,content] of Object.entries(files)) {
    const name=Buffer.from(key),data=Buffer.from(content),bytes=method===8?deflateRawSync(data):data;
    const local=Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50,0);
    local.writeUInt16LE(20,4);
    local.writeUInt16LE(method,8);
    local.writeUInt32LE(crc32(data),14);
    local.writeUInt32LE(bytes.length,18);
    local.writeUInt32LE(data.length,22);
    local.writeUInt16LE(name.length,26);
    const central=Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50,0);
    local.copy(central,6,4);
    central.writeUInt32LE(offset,42);
    chunks.push(local,name,bytes);
    metadata.push(central,name);
    offset+=local.length+name.length+bytes.length;
  }
  const end=Buffer.alloc(22),directory=Buffer.concat(metadata);
  end.writeUInt32LE(0x06054b50,0);
  end.writeUInt16LE(metadata.length/2,8);
  end.writeUInt16LE(metadata.length/2,10);
  end.writeUInt32LE(directory.length,12);
  end.writeUInt32LE(offset,16);
  return Buffer.concat([...chunks,directory,end]);
}
function workbook(epoch1904=false,method=8) {
  const serial=(Date.UTC(2025,4,1,12,36,57)-Date.UTC(epoch1904?1904:1899,epoch1904?0:11,epoch1904?1:30))/86400000;
  const fields=wx.split(',');
  const shared='<sst>'+fields.map(s=>'<si><t>'+s+'</t></si>').join('')+'<si><r><t>青屿</t></r><r><t>&amp;咖啡</t></r></si></sst>';
  const header=fields.map((_,i)=>'<c r="'+String.fromCharCode(65+i)+'3" t="s"><v>'+i+'</v></c>').join('');
  const sheet='<worksheet><sheetData><row r="1"><c t="inlineStr"><is><t>微信支付账单明细</t></is></c></row>'+
    '<row r="3">'+header+'</row><row r="4"><c r="A4"><v>'+serial+'</v></c>'+
    '<c r="B4" t="inlineStr"><is><t>商户消费</t></is></c><c r="C4" t="s"><v>11</v></c>'+
    '<c r="E4" t="inlineStr"><is><t>支出</t></is></c><c r="F4" t="n"><v>22.80</v></c>'+
    '<c r="G4"/><c r="H4" t="str"><v>支付成功</v></c>'+
    '<c r="I4" t="inlineStr"><is><t>002345678901234567890</t></is></c></row></sheetData></worksheet>';
  return archive({
    'xl/workbook.xml':'<workbook><workbookPr date1904="'+Number(epoch1904)+'"/></workbook>',
    'xl/worksheets/sheet1.xml':'<worksheet><sheetData/></worksheet>',
    'xl/sharedStrings.xml':shared,
    'xl/worksheets/sheet2.xml':sheet
  },method);
}
async function historicalLedger() {
  const heading='账单日期,分类筛选,记账分类,收支类型,备注,金额';
  const serial=(Date.UTC(2024,1,29,22,59,58)-Date.UTC(1899,11,30))/86400000;
  const header=heading.split(',').map(s=>'<c t="inlineStr"><is><t>'+s+'</t></is></c>').join('');
  const sheet='<worksheet><sheetData><row>'+header+'</row>'+
    '<row><c><v>'+serial+'</v></c><c t="str"><v>餐饮</v></c><c t="str"><v>下午茶</v></c>'+
    '<c t="str"><v>支出</v></c><c t="str"><v>茶&amp;点心</v></c><c t="str"><v>19.90</v></c></row>'+
    '<row><c t="str"><v>2025-01-01 00:01:06</v></c><c t="str"><v>薪资</v></c><c t="str"><v>薪资</v></c>'+
    '<c t="str"><v>收入</v></c><c r="F3"><v>3180.01</v></c></row></sheetData></worksheet>';
  const excel=await read(archive({'xl/workbook.xml':'<workbook/>','xl/worksheets/sheet1.xml':sheet}),'历史.xlsx');
  assert.equal(excel.source,'ledger');
  assert.equal(excel.skipped,0);
  assert.deepEqual(excel.rows.map(r=>[r.source,r.channel,r.time,r.type,r.cents,r.category,r.merchant,r.note]),[
    ['ledger','历史账本',new Date(2024,1,29,22,59,58).getTime(),'expense',1990,'餐饮','下午茶','茶&点心'],
    ['ledger','历史账本',new Date(2025,0,1,0,1,6).getTime(),'income',318001,'工资','薪资','']
  ]);
  const csv=await read('\ufeff'+heading+'\r\n'+[
    '2025-02-02 09:30,购物,日用品,支出,"纸巾,牙刷",16.08',
    '2025-02-02 09:30,购物,文具,支出,,16.08',
    '2025-02-03,住房,房租,支出,,980',
    '2025-02-03,教育,学费,支出,,97.25',
    '2025-02-04,消费,消费,支出,美团打车,14.00',
    '2025-02-04,消费,消费,支出,,0.01',
    '2025-02-05,转账,转账,支出,,23.15',
    '2025-02-05,还款,还款,支出,,68.99',
    '2025-02-06,购物,购物,支出,,0.00',
    '2025-02-06,消费,消费,支出,,0',
    '2025-02-06,购物,购物,支出,,非金额',
    '2025-02-30,购物,购物,支出,,2.01',
    '2025-02-06,购物,购物,未知,,2.02'
  ].join('\r\n'));
  assert.equal(csv.source,'ledger');
  assert.equal(csv.skipped,5);
  assert.equal(csv.zero,2);
  assert.equal(csv.rows[0].note,'纸巾,牙刷');
  assert.deepEqual(csv.rows.slice(0,6).map(r=>r.category),['购物','购物','居家','学习','交通','其他']);
  assert.deepEqual(csv.rows.map(r=>r.cents),[1608,1608,98000,9725,1400,1,2315,6899]);
  assert.ok(csv.rows.every(r=>r.type==='expense'));
  // A damaged payment export must not silently bypass transaction-status checks.
  await assert.rejects(read(wx.replace('当前状态','')+'\n2025-02-06,商户消费,服饰,商品,支出,9.99'),/没有找到/);
  await assert.rejects(read('账单日期,收支类型,备注,金额\n2025-02-06,支出,订单,9.99'),/没有找到/);
}
async function main() {
  const wechat=await read('\ufeff微信支付账单明细\r\n共 4 笔记录\r\n'+wx+'\r\n'+[
    '2025-03-01 09:30:02,商户消费,"小禾, ""面馆""","牛肉面\r\n小碗",支出,￥18.80,零钱,支付成功,000112233445566778899\t,不保存,不保存',
    '2025/03/02 08:56,微信红包,小明,/,收入,¥5,零钱,已存入零钱,ref-2',
    '2025年03月02日 08:57,商户消费退款,青屿超市,/,/,12.00,零钱,退款成功,ref-3',
    '2025-03-03 00:30:00,信用卡还款,银行,/,中性,"1,280.12",零钱,还款成功,ref-4',
    '2025-03-03 09:30:00,转账,好友,/,支出,100,零钱,对方已收钱,ref-5',
    '2025-03-03 09:31:00,转账,好友,/,收入,20.00,零钱,已收钱,ref-6',
    '2025-03-03 09:32:00,商户消费,12345678901,/,支出,0.01,零钱,支付成功,1.28E+19',
    '2025-03-03 09:33:00,商户消费,豆坊,/,支出,10,零钱,交易关闭',
    '2025-03-03 09:34:00,商户消费,豆坊,/,支出,10,零钱,支付失败',
    '2025-03-03 09:35:00,商户消费,豆坊,/,支出,10,零钱,待支付',
    '2025-03-03 09:36:00,商户消费,豆坊,/,支出,10,零钱,已退款(￥10.00)',
    '2025-03-03 09:37:00,零钱提现,银行卡,/,/,10,零钱,交易成功',
    '合计,,,,,123.00'
  ].join('\r\n'));
  assert.equal(wechat.source,'wechat');
  assert.equal(wechat.skipped,5);
  assert.equal(wechat.rows.length,7);
  assert.deepEqual(wechat.rows[0],{
    source:'wechat',channel:'微信支付',note:'',type:'expense',category:'餐饮',merchant:'小禾, "面馆"',
    time:new Date(2025,2,1,9,30,2).getTime(),reference:'000112233445566778899',cents:1880
  });
  assert.deepEqual(wechat.rows.slice(1).map(r=>[r.type,r.category,r.cents]),[
    ['income','红包',500],['income','退款',1200],['transfer','还款',128012],
    ['expense','',10000],['income','',2000],['expense','',1]
  ]);
  assert.equal(wechat.rows[6].merchant,'');
  assert.equal(wechat.rows[6].reference,'');
  const alipay=await read('支付宝交易明细\n-----------交易明细-----------\n'+ali+'\n'+[
    '2025-03-02 11:30:00,交通出行,本地交通,x,乘车,支出,3.00,余额,交易成功,ALIPAY_002,,,',
    '2025-03-02 11:31:00,工资收入,公司,x,薪资,收入,5280,余额,交易成功,ALIPAY_003,,,',
    '2025-03-02 11:32:00,退款,本地交通,x,票款,不计收支,3.00,余额,退款成功,ALIPAY_004,,,',
    '2025-03-02 11:33:00,金融理财,余额宝,x,余额转入,不计收支,600,余额,交易成功,ALIPAY_005,,,',
    '2025-03-02 11:34:00,其他,小店,x,/,支出,0,余额,交易成功,ALIPAY_006,,,',
    '2025-02-30 11:35:00,其他,小店,x,/,支出,4.80,余额,交易成功,ALIPAY_007,,,',
    '2025-02-25 11:36:00,其他,小店,x,/,支出,3.456,余额,交易成功,ALIPAY_008,,,',
    '2025-02-25 11:37:00,其他,小店,x,/,支出,4.92,余额,等待对方确认,ALIPAY_009,,,',
    '-----------交易明细结束-----------'
  ].join('\n'));
  assert.equal(alipay.source,'alipay');
  assert.deepEqual(alipay.rows.map(r=>[r.channel,r.category,r.cents]),[
    ['支付宝','交通',300],['支付宝','工资',528000],['支付宝','退款',300]
  ]);
  assert.equal(alipay.skipped,5);
  const old=await read('交易号,交易创建时间,付款时间 ,类型,交易对方,商品名称,金额（元）,收/支,交易状态\n000011234,2025-03-01 19:00,2025-03-01 20:10,消费,书店,小说,35.50,支出,交易成功');
  assert.equal(old.rows[0].time,new Date(2025,2,1,20,10).getTime());
  assert.equal(old.rows[0].category,'学习');
  const gbk=await read(Buffer.from('vbvS18qxvOQsvbvS17fWwOAsvbvS17bUt70syczGt8u1w/csytUv1qcsvfC27iy9u9LX17TMrCy9u9LXtqm1pbrFCjIwMjUtMDMtMDQgMTU6MDg6MDEsss3S+8PAyrMstrm3uyy2ub2sLNans/YsNy44MCy9u9LXs8m5piwxMjM0NTY3ODkwMTIzNDU2Nzg5MA==','base64'));
  assert.equal(gbk.rows[0].merchant,'豆坊');
  assert.equal(gbk.rows[0].category,'餐饮');
  assert.equal(gbk.rows[0].cents,780);
  for(const epoch of [true,false])for(const method of [0,8]) {
    const excel=await read(workbook(epoch,method),'微信支付.xlsx');
    assert.equal(excel.rows.length,1);
    assert.deepEqual(excel.rows[0],{time:new Date(2025,4,1,12,36,57).getTime(),type:'expense',channel:'微信支付',
      cents:2280,category:'餐饮',merchant:'青屿&咖啡',source:'wechat',reference:'002345678901234567890',note:''});
  }
  await assert.rejects(read('无效头部'),/没有找到/);
  await assert.rejects(read('oops','对账.zip'),/请先/);
  await assert.rejects(read('oops','对账.xlsx'),/Excel/);
  await assert.rejects(read(archive({'xl/worksheets/sheet1.xml':'<!DOCTYPE test><worksheet/>'}),'x.xlsx'),/Excel/);
  await assert.rejects(read(wx+'\n"abc'),/引号/);
  await assert.rejects(BillReader.read({size:15*1024*1024}),/过大/);
  const bomb=workbook();
  bomb.writeUInt32LE(40*1024*1024,bomb.indexOf(Buffer.from('504b0102','hex'))+24);
  await assert.rejects(read(bomb,'x.xlsx'),/过大/);
  await historicalLedger();
  console.log('BillReader CSV, GBK, XLSX, historical ledger, filtering and size checks passed');
}
if(require.main===module)main().catch(err=>{console.error(err);process.exitCode=1});
module.exports={workbook};
