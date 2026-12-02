import { Hono } from 'hono';
import { z } from 'zod';
import { authMiddleware, type AuthVariables } from '../middleware/auth';
import type { Env } from '../types';

const app=new Hono<{Bindings:Env;Variables:AuthVariables}>();
app.use('*',authMiddleware);
const schema=z.object({
 title:z.string().trim().min(3).max(160),
 siteName:z.string().trim().min(2).max(180),
 activity:z.string().trim().min(2).max(160),
 hazard:z.string().trim().min(5).max(2000),
 likelihood:z.number().int().min(1).max(5),
 severity:z.number().int().min(1).max(5),
 existingControls:z.string().max(2000).optional().default(''),
 recommendations:z.array(z.string().trim().min(3).max(300)).max(10).optional().default([]),
 sessionId:z.string().nullable().optional()
});
const level=(score:number)=>score>=71?'CRITICAL':score>=41?'HIGH':score>=21?'MEDIUM':'LOW';
const suggested=(score:number)=>score>=71?['Жұмысты дереу тоқтату және қауіпті аймақты оқшаулау','Қауіпсіздік менеджерінің рұқсатынсыз жұмысты қайта бастамау','Жедел түзету тапсырмасын тағайындау']:score>=41?['Қосымша қорғаныс шараларын енгізу','Жауапты маманды тағайындау және орындалуын бақылау','Жұмыс басталғанға дейін тәуекелді қайта бағалау']:score>=21?['Қолданыстағы бақылау шараларын тексеру','Қызметкерлерге қауіпсіздік нұсқамасын өткізу']:['Қолданыстағы бақылау шараларын сақтау','Жоспарлы бақылауды жалғастыру'];
app.get('/',async c=>{
 const u=c.get('user');
 const where=u.role==='EMPLOYEE'?'WHERE a.assessed_by=?':u.role==='SUPERVISOR'?'WHERE (a.department_id=? OR a.assessed_by=?)':'';
 const binds=u.role==='EMPLOYEE'?[u.id]:u.role==='SUPERVISOR'?[u.departmentId||'',u.id]:[];
 const rows=await c.env.DB.prepare(`SELECT a.id,a.session_id AS sessionId,a.risk_score AS riskScore,a.risk_level AS riskLevel,a.factors_json AS factorsJson,a.recommendations_json AS recommendationsJson,a.created_at AS createdAt,u.full_name AS assessorName,d.name AS departmentName FROM safety_risk_assessments a LEFT JOIN users u ON u.id=a.assessed_by LEFT JOIN departments d ON d.id=a.department_id ${where} ORDER BY a.created_at DESC LIMIT 200`).bind(...binds).all();
 return c.json({assessments:rows.results});
});
app.post('/',async c=>{
 const u=c.get('user'),parsed=schema.safeParse(await c.req.json().catch(()=>null));
 if(!parsed.success)return c.json({error:{code:'VALIDATION_ERROR',message:parsed.error.issues[0]?.message||'Мәліметтерді дұрыс толтырыңыз'}},400);
 const d=parsed.data,score=d.likelihood*d.severity*4,risk=level(score),id=crypto.randomUUID();
 if(d.sessionId){const session=await c.env.DB.prepare('SELECT employee_id FROM safety_sessions WHERE id=?').bind(d.sessionId).first<{employee_id:string}>();if(!session)return c.json({error:{code:'SESSION_NOT_FOUND',message:'Жұмыс сессиясы табылмады'}},404);if(u.role==='EMPLOYEE'&&session.employee_id!==u.id)return c.json({error:{code:'FORBIDDEN',message:'Бұл сессияға рұқсат жоқ'}},403);}
 const factors={title:d.title,siteName:d.siteName,activity:d.activity,hazard:d.hazard,likelihood:d.likelihood,severity:d.severity,existingControls:d.existingControls};
 const recommendations=[...new Set([...suggested(score),...d.recommendations])];
 await c.env.DB.prepare('INSERT INTO safety_risk_assessments(id,session_id,department_id,assessed_by,risk_score,risk_level,factors_json,recommendations_json) VALUES(?,?,?,?,?,?,?,?)').bind(id,d.sessionId||null,u.departmentId, u.id,score,risk,JSON.stringify(factors),JSON.stringify(recommendations)).run();
 await c.env.DB.prepare('INSERT INTO audit_logs(id,actor_user_id,action,resource_type,resource_id,department_id,metadata_json) VALUES(?,?,?,?,?,?,?)').bind(crypto.randomUUID(),u.id,'RISK_ASSESSMENT_CREATED','RISK_ASSESSMENT',id,u.departmentId,JSON.stringify({riskScore:score,riskLevel:risk})).run();
 return c.json({ok:true,id,riskScore:score,riskLevel:risk,recommendations},201);
});
app.get('/:id',async c=>{
 const u=c.get('user'),id=c.req.param('id');
 const row=await c.env.DB.prepare('SELECT a.id,a.assessed_by AS assessedBy,a.department_id AS departmentId,a.risk_score AS riskScore,a.risk_level AS riskLevel,a.factors_json AS factorsJson,a.recommendations_json AS recommendationsJson,a.created_at AS createdAt,u.full_name AS assessorName FROM safety_risk_assessments a LEFT JOIN users u ON u.id=a.assessed_by WHERE a.id=?').bind(id).first<{id:string;assessedBy:string|null;departmentId:string|null;riskScore:number;riskLevel:string;factorsJson:string;recommendationsJson:string;createdAt:string;assessorName:string|null}>();
 if(!row)return c.json({error:{code:'NOT_FOUND',message:'Тәуекел бағасы табылмады'}},404);
 if(u.role==='EMPLOYEE'&&row.assessedBy!==u.id)return c.json({error:{code:'FORBIDDEN',message:'Рұқсат жоқ'}},403);
 if(u.role==='SUPERVISOR'&&row.departmentId!==u.departmentId&&row.assessedBy!==u.id)return c.json({error:{code:'FORBIDDEN',message:'Бұл бөлімге рұқсат жоқ'}},403);
 return c.json({assessment:{...row,factors:JSON.parse(row.factorsJson),recommendations:JSON.parse(row.recommendationsJson)}});
});
export default app;
