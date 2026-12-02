PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS inspection_templates (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'GENERAL',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS inspection_template_items (
  id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL REFERENCES inspection_templates(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  guidance TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_required INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS safety_inspections (
  id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL REFERENCES inspection_templates(id),
  inspector_id TEXT NOT NULL REFERENCES users(id),
  department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
  site_name TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK(status IN ('SUBMITTED','REVIEWED','CLOSED')),
  corrective_work_order_id TEXT REFERENCES work_orders(id) ON DELETE SET NULL,
  submitted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  reviewed_at TEXT
);
CREATE TABLE IF NOT EXISTS safety_inspection_answers (
  id TEXT PRIMARY KEY,
  inspection_id TEXT NOT NULL REFERENCES safety_inspections(id) ON DELETE CASCADE,
  template_item_id TEXT NOT NULL REFERENCES inspection_template_items(id),
  result TEXT NOT NULL CHECK(result IN ('PASS','FAIL','NA')),
  risk_level TEXT NOT NULL DEFAULT 'LOW' CHECK(risk_level IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  comment TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(inspection_id,template_item_id)
);
CREATE TABLE IF NOT EXISTS safety_inspection_history (
  id TEXT PRIMARY KEY,
  inspection_id TEXT NOT NULL REFERENCES safety_inspections(id) ON DELETE CASCADE,
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_inspections_department ON safety_inspections(department_id,submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_inspection_answers_inspection ON safety_inspection_answers(inspection_id);

INSERT OR IGNORE INTO inspection_templates(id,title,description,category) VALUES
('tmpl-workplace-basic','Жұмыс орнының жалпы қауіпсіздігі','Жұмыс орнындағы негізгі қауіптерді күнделікті тексеру','WORKPLACE'),
('tmpl-electrical','Электр қауіпсіздігі','Электр жабдықтары мен кабельдердің қауіпсіздігін тексеру','ELECTRICAL');
INSERT OR IGNORE INTO inspection_template_items(id,template_id,title,guidance,sort_order) VALUES
('wi-1','tmpl-workplace-basic','Өту жолдары бос және кедергісіз','Өту жолында заттар, төгілген сұйықтық немесе құлау қаупі жоқ',1),
('wi-2','tmpl-workplace-basic','Жұмыс орны таза және реттелген','Қалдықтар уақытылы жиналған, жұмыс аймағы реттелген',2),
('wi-3','tmpl-workplace-basic','Жеке қорғаныс құралдары қолжетімді','Қызметкерлерге қажетті ЖҚҚ берілген және жарамды',3),
('wi-4','tmpl-workplace-basic','Өрт сөндіргішке қолжетімділік бар','Өрт сөндіргіш көрінетін, қолжетімді және тексеру мерзімі жарамды',4),
('wi-5','tmpl-workplace-basic','Ескерту белгілері орнатылған','Қауіпті аймақтар белгіленген және қоршалған',5),
('el-1','tmpl-electrical','Кабельдер мен сымдардың оқшаулауы бүтін','Ашық өткізгіштер, зақымдалған оқшаулау жоқ',1),
('el-2','tmpl-electrical','Электр қалқаны жабық және белгіленген','Қалқанға бөгде адамдардың қолжетімділігі шектелген',2),
('el-3','tmpl-electrical','Жерге қосу жүйесі жарамды','Жерге қосу және қорғаныс ажыратқыштары қарастырылған',3),
('el-4','tmpl-electrical','Электр жабдығының корпусы зақымдалмаған','Жарық, күйік ізі немесе бос бөлшектер жоқ',4),
('el-5','tmpl-electrical','Жөндеу алдында энергия ажыратылған','Қауіпсіз ажырату және белгілеу тәртібі сақталған',5);
