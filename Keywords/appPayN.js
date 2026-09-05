/* Apple Pay 168-byte generator: TC90 + TCR0/TCR1/TCR4/TCR5 + TC91/TC92. */
(async function (page, reqElement, xpathval, testdata, timeoutsec) {
  let fs, path, crypto, data;
  try {
    fs = require('fs'); path = require('path'); crypto = require('crypto');
    data = typeof testdata === 'string' ? JSON.parse(testdata) : testdata;
  } catch (e) { return 'Failed. Invalid JSON/runtime: ' + e.message; }

  const L = 168, BIN = '454899';
  const fail = e => 'Failed. ' + (e && e.message ? e.message : String(e));

  // REVERSAL MODE: copy the source and replace only positions 1-2 of details.
  const createReversal = () => {
    const sourcePath = String(data.SOURCE_FILE_PATH || '').trim();
    const reversalType = String(data.REVERSAL_TRANSACTION_TYPE || data.TRANSACTION_TYPE || '').trim();
    if (!sourcePath) throw Error('SOURCE_FILE_PATH is required for REVERSAL mode');
    if (!['25', '26', '27'].includes(reversalType)) throw Error('TRANSACTION_TYPE must be 25, 26, or 27 for REVERSAL mode');
    if (!fs.existsSync(sourcePath)) throw Error('Source file not found: ' + sourcePath);
    if (!fs.statSync(sourcePath).isFile()) throw Error('SOURCE_FILE_PATH is not a file: ' + sourcePath);

    const original = fs.readFileSync(sourcePath, 'ascii');
    if (!original.length) throw Error('Source file is empty: ' + sourcePath);
    const eol = original.includes('\r\n') ? '\r\n' : '\n';
    const hasFinalEol = original.endsWith(eol);
    const sourceLines = original.split(eol);
    if (hasFinalEol) sourceLines.pop();
    if (sourceLines.length < 4) throw Error('Source file does not contain header, detail records, and trailers');

    let changedCount = 0;
    const reversedLines = sourceLines.map((line, index) => {
      if (line.length !== L) throw Error(`Source line ${index + 1} length ${line.length}; expected ${L}`);
      const recordCode = line.slice(0, 2);
      if (recordCode === '90' || recordCode === '91' || recordCode === '92') return line;
      const sequence = line.slice(3, 4);
      if (!['0', '1', '4', '5'].includes(sequence)) throw Error(`Unsupported detail sequence "${sequence}" at line ${index + 1}`);
      if (!['05', '06', '07', '25', '26', '27'].includes(recordCode)) throw Error(`Unsupported transaction type "${recordCode}" at line ${index + 1}`);
      changedCount++;
      return reversalType + line.slice(2);
    });

    if (!changedCount) throw Error('No TCR0/TCR1/TCR4/TCR5 detail records were found');
    if (reversedLines[0].slice(0, 2) !== '90') throw Error('First source record must be TC90');
    if (reversedLines.at(-2).slice(0, 2) !== '91' || reversedLines.at(-1).slice(0, 2) !== '92') throw Error('Last records must be TC91 and TC92');

    const d = new Date();
    const stamp = `${String(d.getDate()).padStart(2,'0')}${String(d.getMonth()+1).padStart(2,'0')}${d.getFullYear()}_${String(d.getHours()).padStart(2,'0')}${String(d.getMinutes()).padStart(2,'0')}${String(d.getSeconds()).padStart(2,'0')}`;
    const parsed = path.parse(sourcePath);
    let output = String(data.OUTPUT_PATH || '').trim();
    if (!output) output = path.join(parsed.dir, `${parsed.name}_REVERSAL_${reversalType}_${stamp}${parsed.ext || '.txt'}`);
    else if (!/\.txt$/i.test(output)) output = path.join(output, `${parsed.name}_REVERSAL_${reversalType}_${stamp}${parsed.ext || '.txt'}`);
    if (path.resolve(output).toLowerCase() === path.resolve(sourcePath).toLowerCase()) throw Error('OUTPUT_PATH cannot overwrite SOURCE_FILE_PATH');

    fs.mkdirSync(path.dirname(output), { recursive: true });
    const reversed = reversedLines.join(eol) + (hasFinalEol ? eol : '');
    fs.writeFileSync(output, reversed, 'ascii');
    if (fs.readFileSync(output, 'ascii') !== reversed) throw Error('Reversal read-back verification failed');

    for (let i = 0; i < sourceLines.length; i++) {
      const code = sourceLines[i].slice(0, 2);
      if (code === '90' || code === '91' || code === '92') {
        if (sourceLines[i] !== reversedLines[i]) throw Error(`Protected record changed at line ${i + 1}`);
      } else {
        if (sourceLines[i].slice(2) !== reversedLines[i].slice(2)) throw Error(`Unexpected change after position 2 at line ${i + 1}`);
        if (reversedLines[i].slice(0, 2) !== reversalType) throw Error(`Reversal type check failed at line ${i + 1}`);
      }
    }

    global.retvalue = output;
    return `Success. Apple Pay reversal file generated: ${output}`;
  };
  const date = v => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || '').trim());
    if (!m) return null;
    const y=+m[1], mo=+m[2], d=+m[3], x=new Date(Date.UTC(y,mo-1,d));
    if (x.getUTCFullYear()!==y || x.getUTCMonth()+1!==mo || x.getUTCDate()!==d) return null;
    const yd=Math.floor((x-Date.UTC(y,0,1))/86400000)+1;
    return {MMDD:String(mo).padStart(2,'0')+String(d).padStart(2,'0'),YDDD:String(y%10)+String(yd).padStart(3,'0'),YYDDD:String(y%100).padStart(2,'0')+String(yd).padStart(3,'0')};
  };
  const num = (v,n,label,pad=true) => {
    let s=String(v==null?'':v); if(!/^\d+$/.test(s)) throw Error(label+' must contain digits only');
    if(s.length>n) throw Error(label+' exceeds length '+n); return pad?s.padStart(n,'0'):s.padEnd(n,' ');
  };
  const text = (v,n,label) => {
    const s=String(v==null?'':v); if(/[^\x20-\x7E]/.test(s)||s.length>n) throw Error(label+' is invalid or exceeds length '+n);
    return s.padEnd(n,' ');
  };
  const money = (v,n,label) => {
    const s=String(v==null?'':v).trim().replace(/,/g,''); if(!/^\d+(\.\d{1,2})?$/.test(s)) throw Error(label+' is not a valid amount');
    const [w,f='']=s.split('.'), z=(BigInt(w)*100n+BigInt((f+'00').slice(0,2))).toString();
    if(z.length>n) throw Error(label+' exceeds length '+n); return z.padStart(n,'0');
  };
  const blank=()=>new Array(L).fill(' ');
  const put=(b,p,n,v)=>{if(String(v).length!==n)throw Error(`Position ${p} requires ${n} characters`);for(let i=0;i<n;i++)b[p-1+i]=String(v)[i];};
  const card=v=>{let s=String(v||'');if(!/^\d+$/.test(s))throw Error('CARD_NO must be numeric');if(s.length===16)s+='000';if(s.length!==19)throw Error('CARD_NO must be 16 or 19 digits');return s;};
  const hash=(seed,n)=>{let x=2166136261,o='';for(const c of seed){x^=c.charCodeAt(0);x=Math.imul(x,16777619)>>>0;}while(o.length<n){x=(Math.imul(x,1664525)+1013904223)>>>0;o+=String(x).padStart(10,'0');}return o.slice(0,n);};
  const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
  const authCode=()=>String(crypto.randomInt(0,1000000)).padStart(6,'0');
  const field=(b,p,n,v,type,label)=>put(b,p,n,type==='N'?num(v,n,label):text(v,n,label));

  try {
    if(!data||typeof data!=='object')throw Error('testdata must be a JSON object');
    const requestedMode = String(data.MODE || data.TXN_MODE || 'ORIGINAL').trim().toUpperCase();
    if (requestedMode === 'REVERSAL') return createReversal();
    if (!['ORIGINAL', 'GENERATE'].includes(requestedMode)) throw Error('MODE must be ORIGINAL, GENERATE, or REVERSAL');
    const systemDate=today();
    const businessDateValue=data.BUSINESS_DATE||systemDate;
    const bd=date(businessDateValue); if(!bd)throw Error('BUSINESS_DATE must be valid YYYY-MM-DD when supplied');
    const transactions=Array.isArray(data.TRANSACTIONS)?data.TRANSACTIONS:[data];
    if(!transactions.length)throw Error('At least one transaction is required');

    /* Templates reproduce the supplied working Apple Pay file's constants. */
    const header=blank();
    field(header,1,2,'90','N','Header code'); field(header,3,6,BIN,'N','BIN'); field(header,9,5,bd.YYDDD,'N','Processing date');
    put(header,14,65,'     2426800413     0000      000000000000000000784BOMAN      001');

    const records=[]; let destTotal=0n, srcTotal=0n;
    for(let i=0;i<transactions.length;i++){
      const t=transactions[i], q=`TRANSACTIONS[${i}]`, code=String(t.TRANSACTION_TYPE||'');
      if(!['05','06','07','25','26','27'].includes(code))throw Error(q+'.TRANSACTION_TYPE is invalid');
      const td=date(t.TRANSACTION_DATE||systemDate);if(!td)throw Error(q+'.TRANSACTION_DATE is invalid');
      const da=money(t.DES_AMOUNT,12,q+'.DES_AMOUNT'),sa=money(t.SRC_AMOUNT,12,q+'.SRC_AMOUNT');
      const dc=num(t.DES_CURRENCY,3,q+'.DES_CURRENCY'),sc=num(t.SRC_CURRENCY,3,q+'.SRC_CURRENCY');
      const auth=num(t.AUTH_CODE||authCode(),6,q+'.AUTH_CODE');
      const req=num(t.TOKEN_REQUESTOR_ID||'40010030273',11,q+'.TOKEN_REQUESTOR_ID');
      const pan=num(t.PAN_TOKEN||t.TOKEN_PAN||'4547937354800588',16,q+'.PAN_TOKEN');
      const seed=[businessDateValue,i,code,t.CARD_NO,auth].join('|');
      const ref=num(t.REFERENCE_NUMBER||hash(seed,23),23,q+'.REFERENCE_NUMBER');
      const tid=num(t.TRANSACTION_IDENTIFIER||hash(seed+'|TID',15),15,q+'.TRANSACTION_IDENTIFIER');

      const r0=blank();
      field(r0,1,2,code,'N','TCR0 code');field(r0,3,1,t.TC_QUALIFIER||'0','N','Qualifier');field(r0,4,1,'0','N','Sequence');
      field(r0,5,19,card(t.CARD_NO),'N','Card');put(r0,24,1,'Z');field(r0,27,23,ref,'N','Reference');
      field(r0,50,8,t.MEMBER_ID||'00159901','N','Member');field(r0,58,4,td.MMDD,'N','Purchase date');
      field(r0,62,12,da,'N','Destination amount');field(r0,74,3,dc,'N','Destination currency');field(r0,77,12,sa,'N','Source amount');field(r0,89,3,sc,'N','Source currency');
      field(r0,92,25,t.MERCHANT_NAME||'DU Apple Pay','A','Merchant name');field(r0,117,13,t.MERCHANT_CITY||'DUBAI','A','Merchant city');field(r0,130,3,t.MERCHANT_COUNTRY||'AE','A','Merchant country');
      field(r0,133,4,t.MCC||'4814','N','MCC');field(r0,137,5,t.MERCHANT_POSTAL_CODE||'50266','N','Postal code');
      field(r0,147,1,t.USAGE_CODE||'1','N','Usage');field(r0,148,2,t.CHARGEBACK_REASON||'00','N','Chargeback reason');field(r0,150,1,t.SETTLE_FLAG||'8','N','Settle flag');put(r0,151,1,t.PAYMENT_SERVICE_INDICATOR||'N');
      field(r0,152,6,auth,'N','Auth');field(r0,158,1,t.POS_TERMINAL||'1','N','POS terminal');field(r0,160,1,t.CARD_ID||'4','N','Card ID');field(r0,162,2,t.POS_ENTRY_MODE||'01','N','Entry mode');field(r0,164,4,t.CENTRAL_DATE||td.YDDD,'N','Central date');put(r0,168,1,t.REIMBURSEMENT_ATTRIBUTE||(code==='07'||code==='27'?'H':'0'));

      const r1=blank();
      field(r1,1,2,code,'N','TCR1 code');field(r1,3,1,t.TC_QUALIFIER||'0','N','Qualifier');field(r1,4,1,'1','N','Sequence');field(r1,6,2,t.TOKEN_ASSURANCE_METHOD||'11','N','Token assurance');field(r1,17,6,'000000','N','Chargeback reference');
      field(r1,81,15,t.CARD_ACCEPTOR_ID||'817604000','A','Card acceptor');field(r1,96,8,t.TERMINAL_ID||'817604','A','Terminal');field(r1,104,12,'0','N','Reimbursement fee');put(r1,116,1,t.MAIL_PHONE_INDICATOR||'5');field(r1,118,4,t.CONVERSION_DATE||td.YDDD,'N','Conversion date');put(r1,122,2,t.ADDITIONAL_TOKEN_RESPONSE||'10');put(r1,126,1,t.SERVICE_DEVELOPMENT_FIELD||'0');put(r1,127,1,t.AVS_RESPONSE_CODE||'U');put(r1,128,1,t.AUTHORIZATION_SOURCE||'V');put(r1,129,1,t.PURCHASE_ID_FORMAT||'1');put(r1,130,1,t.ACCOUNT_SELECTION||'0');
      field(r1,133,25,t.PURCHASE_IDENTIFIER||hash(seed+'|PID',22),'A','Purchase identifier');field(r1,158,9,'0','N','Cashback');

      const r4=blank();
      field(r4,1,2,code,'N','TCR4 code');field(r4,3,1,t.TC_QUALIFIER||'0','N','Qualifier');field(r4,4,1,'4','N','Sequence');put(r4,15,2,'SD');field(r4,17,4,'0002','N','Network');field(r4,51,8,'0','N','Surcharge');field(r4,77,8,'0','N','Additional fee 1');field(r4,85,8,'0','N','Additional fee 2');field(r4,93,8,'0','N','Discount');field(r4,104,8,'0','N','Surcharge currency');field(r4,112,8,'0','N','FX fee');field(r4,149,11,req,'N','Token requester ID');

      const r5=blank();
      field(r5,1,2,code,'N','TCR5 code');field(r5,3,1,t.TC_QUALIFIER||'0','N','Qualifier');field(r5,4,1,'5','N','Sequence');field(r5,5,15,tid,'N','Transaction identifier');
      field(r5,20,12,money(t.AUTHORIZED_AMOUNT||'5.00',12,q+'.AUTHORIZED_AMOUNT'),'N','Authorized amount');field(r5,32,3,t.AUTHORIZATION_CURRENCY||dc,'N','Authorization currency');field(r5,45,2,'00','N','Multiple clearing sequence');field(r5,47,2,'00','N','Multiple clearing count');
      field(r5,50,12,money(t.TOTAL_AUTHORIZED_AMOUNT||t.AUTHORIZED_AMOUNT||'5.00',12,q+'.TOTAL_AUTHORIZED_AMOUNT'),'N','Total authorized');field(r5,82,10,t.MERCHANT_VERIFICATION_VALUE||'5902360000','N','Merchant verification');field(r5,92,15,t.INTERCHANGE_FEE_AMOUNT||'45000','N','Interchange fee');put(r5,107,1,t.INTERCHANGE_FEE_SIGN||'C');field(r5,108,8,'0','N','Source/base rate');field(r5,116,8,'0','N','Base/dest rate');field(r5,124,12,'0','N','Optional ISA');put(r5,136,2,t.PRODUCT_ID||'N ');field(r5,150,16,pan,'N','PAN token');put(r5,167,1,t.RESERVED_INDICATOR||'C');

      for(const r of [r0,r1,r4,r5])records.push(r.join(''));
      destTotal+=BigInt(da);srcTotal+=BigInt(sa);
    }

    const trailer=code=>{const b=blank();field(b,1,2,code,'N','Trailer code');field(b,3,1,'0','N','Qualifier');field(b,4,1,'0','N','Sequence');field(b,5,6,BIN,'N','BIN');field(b,11,5,bd.YYDDD,'N','Date');field(b,16,15,destTotal.toString(),'N','Destination total');field(b,31,12,transactions.length,'N','Monetary count');field(b,43,6,data.BATCH_NUMBER||'000001','N','Batch');field(b,49,12,records.length+2,'N','TCR count');field(b,61,6,'0','N','Reserved');field(b,75,9,transactions.length+2,'N','Transaction count');field(b,84,18,'0','N','Reserved');field(b,102,15,srcTotal.toString(),'N','Source total');field(b,117,45,'0','N','Reserved');return b.join('');};
    const lines=[header.join(''),...records,trailer('91'),trailer('92')];
    lines.forEach((r,i)=>{if(r.length!==L)throw Error(`Line ${i+1} length ${r.length}; expected 168`);});
    if(lines.length!==1+transactions.length*4+2)throw Error('Record-count validation failed');

    let output=String(data.OUTPUT_PATH||'C:\\Program Files (x86)\\Terra-Agent\\transaction_Out\\').trim();
    if(!/\.txt$/i.test(output)){const d=new Date(),stamp=`${String(d.getDate()).padStart(2,'0')}${String(d.getMonth()+1).padStart(2,'0')}${d.getFullYear()}_${String(d.getHours()).padStart(2,'0')}${String(d.getMinutes()).padStart(2,'0')}${String(d.getSeconds()).padStart(2,'0')}`;output=path.join(output,`APPLEPAY_TXN_PROCESS_${stamp}.txt`);}
    fs.mkdirSync(path.dirname(output),{recursive:true});const content=lines.join('\r\n')+'\r\n';fs.writeFileSync(output,content,'ascii');if(fs.readFileSync(output,'ascii')!==content)throw Error('Read-back verification failed');
    global.retvalue=output;return 'Success. Apple Pay file generated: '+output;
  } catch(e){return fail(e);}
});

/* Only required transaction fields:
TRANSACTION_TYPE, CARD_NO, DES_AMOUNT, DES_CURRENCY, SRC_AMOUNT, SRC_CURRENCY.
They may be supplied directly at root level or inside TRANSACTIONS[]. Current
system date, 6-digit auth, tokens, identifiers, merchant/terminal values and
default output directory are handled internally. Optional overrides remain supported.

Reversal input:
{"MODE":"REVERSAL","SOURCE_FILE_PATH":"C:\\Documents\\APPLEPAY_TXN_PROCESS.txt","TRANSACTION_TYPE":"25"}
Only positions 1-2 of TCR0/TCR1/TCR4/TCR5 are changed. TC90/TC91/TC92 and
all remaining bytes are copied unchanged to a new file.
*/
