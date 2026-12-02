import { Hono } from 'hono';
import { z } from 'zod';
import { authMiddleware, type AuthVariables } from '../middleware/auth';
import type { Env } from '../types';

const app = new Hono<{ Bindings: Env; Variables: AuthVariables }>();
app.use('*', authMiddleware);
const managers = ['SUPERVISOR','DISPATCHER','SAFETY_MANAGER','ADMIN'];
const submitSchema = z.object({
  templateId: z.string().min(1),
  siteName: z.string().trim().min(2).max(180),
  notes: z.string().max(2000).optional().default(''),
  answers: z.array(z.object({
    itemId: z.string().min(1),
    result: z.enum(['PASS','FAIL','NA']),
    riskLevel: z.enum(['LOW','MEDIUM','HIGH','CRITICAL']).default('LOW'),
    comment: z.string().max(1000).optional().default('')
  })).min(1).max(100)
});

app.get('/templates', async c => {
  const rows = await c.env.DB.prepare('SELECT id,title,description,category FROM inspection_templates WHERE is_active=1 ORDER BY title').all();
  const templates = [];
  for (const row of rows.results as Array<{id:string;title:string;description:string;category:string}>) {
    const items = await c.env.DB.prepare('SELECT id,title,guidance,is_required AS isRequired FROM inspection_template_items WHERE template_id=? ORDER BY sort_order').bind(row.id).all();
    templates.push({...row,items:items.results});
  }
  return c.json({templates});
});
app.get('/', async c => {
  const u=c.get('user');
  const where=u.role==='EMPLOYEE'?'WHERE i.inspector_id=?':u.role==='SUPERVISOR'?'WHERE (i.department_id=? OR i.inspector_id=?)':'';
  const values=u.role==='EMPLOYEE'?[u.id]:u.role==='SUPERVISOR'?[u.departmentId||'',u.id]:[];
  const rows=await c.env.DB.prepare(`SELECT i.id,i.site_name AS siteName,i.status,i.notes,i.submitted_at AS submittedAt,i.reviewed_at AS reviewedAt,t.title AS templateTitle,u.full_name AS inspectorName,i.corrective_work_order_id AS correctiveWorkOrderId,(SELECT COUNT(*) FROM safety_inspection_answers a WHERE a.inspection_id=i.id AND a.result='FAIL') AS failedCount,(SELECT a.risk_level FROM safety_inspection_answers a WHERE a.inspection_id=i.id AND a.result='FAIL' ORDER BY CASE a.risk_level WHEN 'CRITICAL' THEN 4 WHEN 'HIGH' THEN 3 WHEN 'MEDIUM' THEN 2 ELSE 1 END DESC LIMIT 1) AS highestRisk FROM safety_inspections i JOIN inspection_templates t ON t.id=i.template_id JOIN users u ON u.id=i.inspector_id ${where} ORDER BY i.submitted_at DESC LIMIT 200`).bind(...values).all();
  return c.json({inspections:rows.results});
});
app.post('/', async c => {
  const u=c.get('user');
  const parsed=submitSchema.safeParse(await c.req.json().catch(()=>null));
  if(!parsed.success)return c.json({error:{code:'VALIDATION_ERROR',message:'Инспекция деректерін және барлық тармақтарды толтырыңыз'}},400);
  const d=parsed.data;
  const template=await c.env.DB.prepare('SELECT id FROM inspection_templates WHERE id=? AND is_active=1').bind(d.templateId).first<{id:string}>();
  if(!template)return c.json({error:{code:'TEMPLATE_NOT_FOUND',message:'Чек-парақ табылмады'}},404);
  const validItems=await c.env.DB.prepare('SELECT id,title FROM inspection_template_items WHERE template_id=?').bind(d.templateId).all<{id:string;title:string}>();
  const allowed=new Set(validItems.results.map(x=>x.id));
  if(d.answers.some(a=>!allowed.has(a.itemId)) || new Set(d.answers.map(a=>a.itemId)).size!==d.answers.length || d.answers.length!==validItems.results.length)
    return c.json({error:{code:'INVALID_ANSWERS',message:'Чек-парақтың барлық тармақтарына бір рет жауап беру қажет'}},400);
  const id=crypto.randomUUID(), failed=d.answers.filter(a=>a.result==='FAIL');
  const urgent=failed.filter(a=>a.riskLevel==='HIGH'||a.riskLevel==='CRITICAL');
  let orderId:string|null=null;
  try {
    await c.env.DB.prepare('INSERT INTO safety_inspections(id,template_id,inspector_id,department_id,site_name,notes) VALUES(?,?,?,?,?,?)').bind(id,d.templateId,u.id,u.departmentId,d.siteName,d.notes).run();
    for(const answer of d.answers) await c.env.DB.prepare('INSERT INTO safety_inspection_answers(id,inspection_id,template_item_id,result,risk_level,comment) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),id,answer.itemId,answer.result,answer.riskLevel,answer.comment).run();
    await c.env.DB.prepare("INSERT INTO safety_inspection_history(id,inspection_id,actor_id,action,note) VALUES(?,?,?,'SUBMITTED',?)").bind(crypto.randomUUID(),id,u.id,'Инспекция жіберілді').run();
    if(urgent.length){
      const assigned=await c.env.DB.prepare(`SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id WHERE u.status='ACTIVE' AND u.department_id=? AND r.code IN ('EMPLOYEE','SUPERVISOR','SAFETY_MANAGER') ORDER BY CASE r.code WHEN 'EMPLOYEE' THEN 0 WHEN 'SUPERVISOR' THEN 1 ELSE 2 END LIMIT 1`).bind(u.departmentId||'').first<{id:string}>();
      if(assigned){
        const title='Инспекция бойынша қауіпті жою: '+d.siteName;
        const description=urgent.map(a=>{const item=validItems.results.find(x=>x.id===a.itemId);return (item?.title||'Қауіп анықталды')+' · '+a.riskLevel+'. '+(a.comment||'Түзету қажет')}).join('\n');
        orderId=crypto.randomUUID();const now=new Date().toISOString(),code='SF-'+now.slice(2,10).replaceAll('-','')+'-'+crypto.randomUUID().slice(0,6).toUpperCase();
        await c.env.DB.prepare('INSERT INTO work_orders(id,code,title,description,site_address,department_id,assigned_to,created_by,due_at,priority) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(orderId,code,title,description,d.siteName,u.departmentId,assigned.id,u.id,null,urgent.some(a=>a.riskLevel==='CRITICAL')?'CRITICAL':'HIGH').run();
        await c.env.DB.prepare('UPDATE safety_inspections SET corrective_work_order_id=? WHERE id=?').bind(orderId,id).run();
        await c.env.DB.prepare('INSERT INTO audit_logs(id,actor_user_id,action,resource_type,resource_id,department_id,metadata_json) VALUES(?,?,?,?,?,?,?)').bind(crypto.randomUUID(),u.id,'WORK_ORDER_CREATED_FROM_INSPECTION','WORK_ORDER',orderId,u.departmentId,JSON.stringify({inspectionId:id,urgentFindings:urgent.length})).run();
      }
    }
  } catch(error) { throw error; }
  return c.json({ok:true,id,correctiveWorkOrderId:orderId,urgentFindings:urgent.length},201);
});
app.get('/:id', async c => {
  const u=c.get('user'),id=c.req.param('id');
  const inspection=await c.env.DB.prepare('SELECT i.id,i.inspector_id AS inspectorId,i.department_id AS departmentId,i.site_name AS siteName,i.notes,i.status,i.submitted_at AS submittedAt,i.reviewed_at AS reviewedAt,i.corrective_work_order_id AS correctiveWorkOrderId,t.title AS templateTitle,u.full_name AS inspectorName FROM safety_inspections i JOIN inspection_templates t ON t.id=i.template_id JOIN users u ON u.id=i.inspector_id WHERE i.id=?').bind(id).first() as Record<string,any>|null;
  if(!inspection)return c.json({error:{code:'NOT_FOUND',message:'Инспекция табылмады'}},404);
  if(u.role==='EMPLOYEE'&&inspection.inspectorId!==u.id)return c.json({error:{code:'FORBIDDEN',message:'Рұқсат жоқ'}},403);
  if(u.role==='SUPERVISOR'&&inspection.departmentId!==u.departmentId&&inspection.inspectorId!==u.id)return c.json({error:{code:'FORBIDDEN',message:'Рұқсат жоқ'}},403);
  const answers=await c.env.DB.prepare('SELECT a.result,a.risk_level AS riskLevel,a.comment,t.title,t.guidance FROM safety_inspection_answers a JOIN inspection_template_items t ON t.id=a.template_item_id WHERE a.inspection_id=? ORDER BY t.sort_order').bind(id).all();
  return c.json({inspection,answers:answers.results});
});
app.patch('/:id/review', async c => {
  const u=c.get('user');if(!managers.includes(u.role))return c.json({error:{code:'FORBIDDEN',message:'Инспекцияны қарауға рұқсат жоқ'}},403);
  const id=c.req.param('id'),parsed=z.object({status:z.enum(['REVIEWED','CLOSED']),note:z.string().trim().min(3).max(1000)}).safeParse(await c.req.json().catch(()=>null));
  if(!parsed.success)return c.json({error:{code:'VALIDATION_ERROR',message:'Күй мен түсіндірмені толтырыңыз'}},400);
  const row=await c.env.DB.prepare('SELECT id,department_id AS departmentId,status FROM safety_inspections WHERE id=?').bind(id).first<{id:string;departmentId:string|null;status:string}>();
  if(!row)return c.json({error:{code:'NOT_FOUND',message:'Инспекция табылмады'}},404);
  if(u.role==='SUPERVISOR'&&row.departmentId!==u.departmentId)return c.json({error:{code:'FORBIDDEN',message:'Бұл инспекция сіздің бөлімге жатпайды'}},403);
  if(row.status==='CLOSED')return c.json({error:{code:'INVALID_STATE',message:'Жабылған инспекцияны өзгертуге болмайды'}},409);
  await c.env.DB.prepare('UPDATE safety_inspections SET status=?,reviewed_at=? WHERE id=?').bind(parsed.data.status,new Date().toISOString(),id).run();
  await c.env.DB.prepare('INSERT INTO safety_inspection_history(id,inspection_id,actor_id,action,note) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),id,u.id,parsed.data.status,parsed.data.note).run();
  return c.json({ok:true,status:parsed.data.status});
});
export default app;
