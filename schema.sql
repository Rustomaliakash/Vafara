CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT,email TEXT UNIQUE,pass TEXT,role TEXT DEFAULT 'customer');
CREATE TABLE IF NOT EXISTS categories(id INTEGER PRIMARY KEY,name TEXT UNIQUE,name_bn TEXT);
CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY,name TEXT,name_bn TEXT,description TEXT,price REAL,sale REAL,category_id INT,stock INT,image TEXT,active INT DEFAULT 1);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,user_id INT,info TEXT,lines TEXT,subtotal REAL,discount REAL,shipping REAL,total REAL,status TEXT DEFAULT 'Pending',payment TEXT DEFAULT 'COD - unpaid',created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS coupons(code TEXT PRIMARY KEY,type TEXT,value REAL,min REAL,max_uses INT,used INT DEFAULT 0,expires TEXT);
CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY,v TEXT);
INSERT OR IGNORE INTO settings VALUES('ship_in','60'),('ship_out','120'),('free_over','2000'),('usd_rate','120');
INSERT OR IGNORE INTO categories(name,name_bn) VALUES('Fashion','ফ্যাশন'),('Electronics','ইলেকট্রনিক্স'),('Beauty','বিউটি'),('Home & Living','হোম ও লিভিং'),('Accessories','অ্যাকসেসরিজ'),('Food','খাবার');
