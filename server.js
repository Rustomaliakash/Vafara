const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const E=process.env, SECRET=E.JWT_SECRET;
if(!SECRET||SECRET.length<32) throw Error('Set JWT_SECRET (32+ chars)');
const db=new DatabaseSync(E.DB_PATH||'vafara.db');
db.exec(fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8'));
for(const c of['products ADD sku TEXT','products ADD images TEXT','products ADD featured INT DEFAULT 0','categories ADD image TEXT'])try{db.exec('ALTER TABLE '+c)}catch(e){if(!/duplicate/.test(e.message))throw e}
db.exec('CREATE TABLE IF NOT EXISTS wishlist(user_id INT,product_id INT,UNIQUE(user_id,product_id));CREATE TABLE IF NOT EXISTS addresses(id INTEGER PRIMARY KEY,user_id INT,phone TEXT,address TEXT,city TEXT,area_name TEXT)');
for(const k of['banner_en','banner_bn','contact'])db.prepare("INSERT OR IGNORE INTO settings VALUES(?,'')").run(k);
db.exec('CREATE TABLE IF NOT EXISTS variants(id INTEGER PRIMARY KEY,product_id INT,label TEXT,stock INT,active INT DEFAULT 1);CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY,user_id INT,text TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP)');
for(const k of['bkash','nagad','rocket','upay'])db.prepare("INSERT OR IGNORE INTO settings VALUES(?,'')").run(k);
for(const k of['bkash','nagad','rocket','upay'])db.prepare("UPDATE settings SET v=? WHERE k=? AND v=''").run('01611483625',k);
const UP=process.env.UPLOAD_DIR||path.join(__dirname,'uploads');fs.mkdirSync(UP,{recursive:true});
const note=(uid,text)=>db.prepare('INSERT INTO notes(user_id,text) VALUES(?,?)').run(uid,text);
const total=id=>db.prepare('UPDATE products SET stock=(SELECT COALESCE(SUM(stock),0) FROM variants WHERE product_id=? AND active=1) WHERE id=?').run(id,id);
function move(l,n){if(l.vid){db.prepare('UPDATE variants SET stock=stock+? WHERE id=?').run(n*l.qty,l.vid);total(l.id)}else db.prepare('UPDATE products SET stock=stock+? WHERE id=?').run(n*l.qty,l.id)}
function variants(pid,text){if(text==null)return;const had=db.prepare('SELECT * FROM variants WHERE product_id=?').all(pid),seen=[];
 for(const row of String(text).split('\n').filter(x=>x.trim())){const a=row.split('|').map(x=>x.trim()),stock=+a.pop(),label=a.join(' / ');if(!label||!Number.isInteger(stock)||stock<0)fail('Variation format: Size | Color | stock');
  const v=had.find(x=>x.label===label);if(v){db.prepare('UPDATE variants SET stock=?,active=1 WHERE id=?').run(stock,v.id);seen.push(v.id)}else seen.push(Number(db.prepare('INSERT INTO variants(product_id,label,stock) VALUES(?,?,?)').run(pid,label,stock).lastInsertRowid))}
 for(const v of had)if(!seen.includes(v.id))db.prepare('UPDATE variants SET active=0 WHERE id=?').run(v.id);
 if(seen.length||had.some(v=>v.active))total(pid)}
const all=(q,...a)=>db.prepare(q).all(...a), one=(q,...a)=>db.prepare(q).get(...a), run=(q,...a)=>db.prepare(q).run(...a);
const hash=(p,s=crypto.randomBytes(16).toString('hex'))=>s+':'+crypto.scryptSync(p,s,64).toString('hex');
const same=(a,b)=>a.length===b.length&&crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
const sign=s=>crypto.createHmac('sha256',SECRET).update(s).digest('base64url');
const token=u=>{const b=Buffer.from(JSON.stringify({id:u.id,v:u.pass.slice(-12),exp:Date.now()+864e5})).toString('base64url');return b+'.'+sign(b)};
function user(req){const [b,s]=(req.headers.authorization||'').slice(7).split('.');if(!s||!same(s,sign(b)))return;
 const p=JSON.parse(Buffer.from(b,'base64url'));if(p.exp>Date.now()){const x=one('SELECT * FROM users WHERE id=?',p.id);if(x&&x.pass.slice(-12)===p.v)return x}}
const fail=(m,c=400)=>{throw Object.assign(Error(m),{code_:c})};
const str=(v,n)=>{v=String(v??'').trim();if(!v||v.length>500)fail('Invalid '+n);return v};
const num=(v,n)=>{v=Number(v);if(!Number.isFinite(v)||v<0)fail('Invalid '+n);return v};
if(E.ADMIN_EMAIL&&E.ADMIN_PASSWORD?.length>=10) run("INSERT OR IGNORE INTO users(name,email,pass,role) VALUES('Admin',?,?,'admin')",E.ADMIN_EMAIL.toLowerCase(),hash(E.ADMIN_PASSWORD));
const settings=()=>Object.fromEntries(all('SELECT * FROM settings').map(r=>[r.k,r.v]));
function quote(items,area,code){
 if(!Array.isArray(items)||!items.length||items.length>50)fail('Cart is empty');
 const qty=new Map();for(const i of items){const q=num(i.qty,'quantity');if(!Number.isInteger(q)||q<1)fail('Invalid quantity');const k=+i.id+':'+(+i.vid||0);qty.set(k,(qty.get(k)||0)+q)}
 const lines=[...qty].map(([k,q])=>{const [id,vid]=k.split(':').map(Number),p=one('SELECT * FROM products WHERE id=? AND active=1',id);if(!p)fail('Product unavailable');
  const has=one('SELECT 1 FROM variants WHERE product_id=? AND active=1',id),v=vid?one('SELECT * FROM variants WHERE id=? AND product_id=? AND active=1',vid,id):null;if(has?!v:vid)fail('Choose a variation');
  if((v||p).stock<q)fail('Not enough stock');return{id,vid,name:p.name+(v?' ('+v.label+')':''),qty:q,price:p.sale||p.price}});
 const s=settings(),subtotal=lines.reduce((a,l)=>a+l.price*l.qty,0);let discount=0,c;
 if(code){c=one('SELECT * FROM coupons WHERE code=?',String(code).toUpperCase());
  if(!c||subtotal<c.min||c.used>=c.max_uses||(c.expires&&c.expires<new Date().toISOString().slice(0,10)))fail('Coupon not valid');
  discount=Math.min(subtotal,c.type==='percent'?Math.round(subtotal*c.value/100):c.value)}
 const shipping=subtotal-discount>+s.free_over?0:+(area==='dhaka'?s.ship_in:s.ship_out);
 return{lines,subtotal,discount,shipping,total:subtotal-discount+shipping,code:c?.code}}
const STATUS=['Pending','Confirmed','Processing','Shipped','Delivered','Cancelled'];
function setStatus(o,st){if(!STATUS.includes(st))fail('Bad status');if(o.status==='Cancelled')fail('Order already cancelled');
 if(st==='Cancelled')for(const l of JSON.parse(o.lines))move(l,1);
 note(o.user_id,'Order '+o.id+': '+st);
 run('UPDATE orders SET status=? WHERE id=?',st,o.id)}
function api(req,url,b){
 const r=req.method+' '+url,u=user(req),need=()=>u||fail('Please log in',401),admin=()=>need().role==='admin'||fail('Forbidden',403);let m;
 if(r==='GET /api/store')return{settings:settings(),categories:all('SELECT * FROM categories'),products:all('SELECT * FROM products WHERE active=1 ORDER BY id DESC').map(p=>({...p,variants:all('SELECT id,label,stock FROM variants WHERE product_id=? AND active=1',p.id)}))};
 if(r==='POST /api/register'){const email=str(b.email,'email').toLowerCase(),p=str(b.password,'password');if(p.length<8)fail('Password needs 8+ characters');
  if(one('SELECT 1 FROM users WHERE email=?',email))fail('Email already registered');
  const id=run('INSERT INTO users(name,email,pass) VALUES(?,?,?)',str(b.name,'name'),email,hash(p)).lastInsertRowid;note(null,'New customer: '+email);return{token:token(one('SELECT * FROM users WHERE id=?',id)),role:'customer'}}
 if(r==='POST /api/login'){const x=one('SELECT * FROM users WHERE email=?',String(b.email).toLowerCase());
  if(!x||!same(hash(String(b.password),x.pass.split(':')[0]),x.pass))fail('Wrong email or password',401);return{token:token(x),role:x.role}}
 if(r==='POST /api/quote')return quote(b.items,b.area,b.coupon);
 if(r==='POST /api/orders'){need();const q=quote(b.items,b.area,b.coupon),info={};
  for(const k of['name','phone','email','address','city','area_name'])info[k]=str(b[k],k);info.notes=String(b.notes||'').slice(0,500);
  const id='VF-'+crypto.randomBytes(5).toString('hex').toUpperCase();
  let pay='COD - unpaid';if(b.method&&b.method!=='cod'){if(!['bkash','nagad','rocket','upay'].includes(b.method)||!settings()[b.method])fail('Payment method unavailable');pay=b.method+' Personal - awaiting verification, TRX '+str(b.trx,'transaction ID')}
  for(const l of q.lines){move(l,-1);if(one('SELECT stock FROM products WHERE id=?',l.id).stock<5)note(null,'Low stock: '+l.name)}
  note(u.id,'Order placed: '+id);note(null,'New order: '+id);
  if(q.code)run('UPDATE coupons SET used=used+1 WHERE code=?',q.code);
  run('INSERT INTO orders(id,user_id,info,lines,subtotal,discount,shipping,total) VALUES(?,?,?,?,?,?,?,?)',id,u.id,JSON.stringify(info),JSON.stringify(q.lines),q.subtotal,q.discount,q.shipping,q.total);run('UPDATE orders SET payment=? WHERE id=?',pay,id);return{id}}
 if(r==='GET /api/orders'){need();return u.role==='admin'?all('SELECT * FROM orders ORDER BY created DESC'):all('SELECT * FROM orders WHERE user_id=? ORDER BY created DESC',u.id)}
 if(m=r.match(/^POST \/api\/orders\/([\w-]+)\/(cancel|status)$/)){need();const o=one('SELECT * FROM orders WHERE id=?',m[1]);if(!o)fail('Not found',404);
  if(m[2]==='status'){admin();setStatus(o,b.status)}else{if(o.user_id!==u.id)fail('Not found',404);if(o.status!=='Pending')fail('Only pending orders can be cancelled');setStatus(o,'Cancelled')}return{ok:1}}
 if(r==='GET /api/me'){need();return{name:u.name,email:u.email,addresses:all('SELECT * FROM addresses WHERE user_id=?',u.id),wishlist:all('SELECT product_id FROM wishlist WHERE user_id=?',u.id).map(x=>x.product_id)}}
 if(r==='POST /api/profile'){need();run('UPDATE users SET name=? WHERE id=?',str(b.name,'name'),u.id);return{ok:1}}
 if(r==='POST /api/password'){need();if(!same(hash(String(b.current),u.pass.split(':')[0]),u.pass))fail('Current password is wrong');if(String(b.password).length<8)fail('Password needs 8+ characters');const pass=hash(String(b.password));run('UPDATE users SET pass=? WHERE id=?',pass,u.id);return{token:token({id:u.id,pass})}}
 if(r==='POST /api/address'){need();run('INSERT INTO addresses(user_id,phone,address,city,area_name) VALUES(?,?,?,?,?)',u.id,...['phone','address','city','area_name'].map(k=>str(b[k],k)));return{ok:1}}
 if(r==='POST /api/address-delete'){need();run('DELETE FROM addresses WHERE id=? AND user_id=?',+b.id,u.id);return{ok:1}}
 if(r==='POST /api/wishlist'){need();if(!run('DELETE FROM wishlist WHERE user_id=? AND product_id=?',u.id,+b.id).changes)run('INSERT INTO wishlist VALUES(?,?)',u.id,+b.id);return{ok:1}}
 if(r==='GET /api/notes'){need();return all(u.role==='admin'?'SELECT * FROM notes WHERE user_id IS NULL OR user_id=? ORDER BY id DESC LIMIT 30':'SELECT * FROM notes WHERE user_id=? ORDER BY id DESC LIMIT 30',u.id)}
 if(url.startsWith('/api/admin/'))admin();
 if(r==='GET /api/admin/report')return{days:all("SELECT date(created,'+6 hours') day,COUNT(*) orders,SUM(total) sales FROM orders WHERE status='Delivered' GROUP BY day ORDER BY day DESC LIMIT 14"),customers:all("SELECT u.name,u.email,COUNT(o.id) orders FROM users u LEFT JOIN orders o ON o.user_id=u.id WHERE u.role='customer' GROUP BY u.id"),admins:all("SELECT email FROM users WHERE role='admin'")};
 if(r==='POST /api/admin/account'){if(String(b.password).length<10)fail('Password needs 10+ characters');const email=str(b.email,'email').toLowerCase();if(one('SELECT 1 FROM users WHERE email=?',email))fail('Email already registered');run("INSERT INTO users(name,email,pass,role) VALUES('Admin',?,?,'admin')",email,hash(String(b.password)));return{ok:1}}
 if(r==='POST /api/admin/category-delete'){if(one('SELECT 1 FROM products WHERE category_id=? AND active=1',+b.id))fail('Move or delete its products first');run('DELETE FROM categories WHERE id=?',+b.id);return{ok:1}}
 if(r==='GET /api/admin/stats')return{...one("SELECT COUNT(*) orders,COALESCE(SUM(status='Pending'),0) pending,COALESCE(SUM(status='Delivered'),0) delivered,COALESCE(SUM(CASE WHEN status='Delivered' THEN total END),0) sales FROM orders"),customers:one("SELECT COUNT(*) n FROM users WHERE role='customer'").n,low_stock:one('SELECT COUNT(*) n FROM products WHERE active=1 AND stock<5').n};
 if(r==='POST /api/admin/product'){const v=[str(b.name,'name'),str(b.name_bn,'Bengali name'),String(b.description||''),num(b.price,'price'),num(b.sale||0,'sale price'),num(b.category_id,'category'),Math.floor(num(b.stock,'stock')),String(b.image||''),String(b.sku||''),String(b.images||''),b.featured?1:0];
  if(b.id)run('UPDATE products SET name=?,name_bn=?,description=?,price=?,sale=?,category_id=?,stock=?,image=?,sku=?,images=?,featured=? WHERE id=?',...v,+b.id);else run('INSERT INTO products(name,name_bn,description,price,sale,category_id,stock,image,sku,images,featured) VALUES(?,?,?,?,?,?,?,?,?,?,?)',...v);variants(b.id?+b.id:one('SELECT MAX(id) i FROM products').i,b.variants);return{ok:1}}
 if(r==='GET /api/admin/coupons')return all('SELECT * FROM coupons');
 if(r==='POST /api/admin/coupon-delete'){run('DELETE FROM coupons WHERE code=?',String(b.code));return{ok:1}}
 if(r==='POST /api/admin/payment'){const o=one('SELECT * FROM orders WHERE id=?',String(b.id));if(!o||!/awaiting/.test(o.payment))fail('Nothing to verify');const p=o.payment.replace('awaiting verification',b.ok?'verified':'rejected');run('UPDATE orders SET payment=? WHERE id=?',p,o.id);note(o.user_id,'Order '+o.id+': '+p);return{ok:1}}
 if(r==='POST /api/admin/upload'){const d=Buffer.from(String(b.data),'base64'),ext=d.subarray(0,4).toString('hex')==='89504e47'?'png':d.subarray(0,3).toString('hex')==='ffd8ff'?'jpg':d.toString('latin1',8,12)==='WEBP'?'webp':fail('Use PNG, JPG or WEBP');if(d.length>2e6)fail('Image must be under 2 MB');const n=crypto.randomBytes(8).toString('hex')+'.'+ext;fs.writeFileSync(path.join(UP,n),d);return{url:'/uploads/'+n}}
 if(r==='POST /api/admin/delete'){run('UPDATE products SET active=0 WHERE id=?',+b.id);return{ok:1}}
 if(r==='POST /api/admin/category'){const v=[str(b.name,'name'),str(b.name_bn,'Bengali name'),String(b.image||'')];if(b.id)run('UPDATE categories SET name=?,name_bn=?,image=? WHERE id=?',...v,+b.id);else run('INSERT INTO categories(name,name_bn,image) VALUES(?,?,?)',...v);return{ok:1}}
 if(r==='POST /api/admin/coupon'){run('INSERT INTO coupons(code,type,value,min,max_uses,expires) VALUES(?,?,?,?,?,?)',str(b.code,'code').toUpperCase(),b.type==='percent'?'percent':'fixed',num(b.value,'value'),num(b.min||0,'minimum'),num(b.max_uses||100,'limit'),String(b.expires||''));return{ok:1}}
 if(r==='POST /api/admin/settings'){for(const k of['ship_in','ship_out','free_over','usd_rate'])if(b[k]!=null&&b[k]!=='')run('UPDATE settings SET v=? WHERE k=?',String(num(b[k],k)),k);for(const k of['banner_en','banner_bn','contact','bkash','nagad','rocket','upay'])if(b[k]!=null)run('UPDATE settings SET v=? WHERE k=?',String(b[k]).slice(0,500),k);return{ok:1}}
 fail('Not found',404)}
const hits=new Map();setInterval(()=>hits.clear(),6e4).unref();
http.createServer((req,res)=>{const url=req.url.split('?')[0];
 const send=(c,d,t='application/json')=>{res.writeHead(c,{'Content-Type':t,'X-Content-Type-Options':'nosniff'});res.end(d)};
 const up=url.match(/^\/uploads\/([a-f0-9]+\.(png|jpg|webp))$/);if(up)return fs.readFile(path.join(UP,up[1]),(e,d)=>e?send(404,''):send(200,d,'image/'+(up[2]==='jpg'?'jpeg':up[2])));
 if(!url.startsWith('/api/')){const f=['/logo.png','/vafara-hero.png','/robots.txt','/sitemap.xml'].includes(url)?url.slice(1):'index.html';return fs.readFile(path.join(__dirname,'public',f),(e,d)=>e?send(404,''):send(200,d,f.endsWith('png')?'image/png':({txt:'text/plain',xml:'application/xml'})[f.split('.')[1]]||'text/html; charset=utf-8'))}
 const k=req.socket.remoteAddress+(/login|register/.test(url)?'a':''),n=(hits.get(k)||0)+1;hits.set(k,n);
 if(n>(k.endsWith('a')?20:300))return send(429,'{"error":"Too many requests"}');
 let raw='';req.on('data',c=>{raw+=c;if(raw.length>(url==='/api/admin/upload'&&user(req)?.role==='admin'?3e6:1e5))req.destroy()});
 req.on('end',()=>{try{const b=raw?JSON.parse(raw):{};db.exec('BEGIN');const out=api(req,url,b);db.exec('COMMIT');send(200,JSON.stringify(out))}
  catch(e){if(db.isTransaction)db.exec('ROLLBACK');send(e.code_||400,JSON.stringify({error:e.code_?e.message:'Request failed'}))}})
}).listen(E.PORT||3000);
