import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {chromium} from 'playwright';
const port=Number(process.env.SUDO_REAL_PORT || 18279),base='http://127.0.0.1:'+port;
const temp=await mkdtemp(join(tmpdir(),'sudo-usable-'));
const proof=resolve(process.env.SUDO_PROOF_DIR || join(temp,'proof'));
await mkdir(proof,{recursive:true});
const env={PATH:process.env.PATH,HOME:temp,TMPDIR:temp,PORT:String(port),SUDO_DB_PATH:join(temp,'launch.sqlite')};
for(const key of ['HTTPS_PROXY','HTTP_PROXY','NO_PROXY','https_proxy','http_proxy','no_proxy','NODE_USE_ENV_PROXY','SSL_CERT_FILE','SSL_CERT_DIR','NODE_EXTRA_CA_CERTS'])
 if(process.env[key]) env[key]=process.env[key];
const useFixture=process.env.SUDO_USE_FIXTURE === '1';
const service=spawn(process.execPath,['--import','tsx',useFixture?'tests/fixtures/api-runner.ts':'server/index.ts'],{env,stdio:'inherit'});
const repo=useFixture?'https://github.com/fixture/app':'https://github.com/alokrajshahi04/takefork';
let browser;
try {
  for(let i=0;i<150;i++){
    if(await fetch(base+'/healthz').then(r=>r.ok,()=>false))break;
    if(i===149||service.exitCode!==null)throw new Error('Sudo did not start');
    await wait(100);
  }
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_PATH});
  for(const width of (process.env.SUDO_WIDTH ? [Number(process.env.SUDO_WIDTH)] : [1440,390])){
    const page=await browser.newPage({viewport:{width,height:900},acceptDownloads:true});
    const errors=[], calls=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>{
      const url=new URL(r.request().url());
      calls.push(url.pathname);
      if(url.origin!==base){errors.push('Unexpected browser request '+url.origin);return r.abort();}
      return r.continue();
    });
    await page.goto(base);
    await page.getByRole('heading',{name:/From repo to release kit/}).waitFor();
    assert(!(await page.getByRole('dialog').isVisible()));
    await page.getByLabel('Public GitHub repository',{exact:true}).fill(repo);
    const submission=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/jobs'));
    const start=page.getByRole('button',{name:'Read repository',exact:false});
    await page.screenshot({path:join(proof,'sudo-entry-'+width+'.png'),fullPage:true});
    await start.click();
    const created=await submission;
    assert.equal(created.status(),202);
    assert.equal(created.request().postDataJSON().skipSuggestions,true);
    const job=await created.json();
    const brief=page.getByRole('button',{name:'Continue to launch stories →'});
    await brief.waitFor();
    for(let i=0;i<100&&await brief.isDisabled();i++){
      const status=await page.request.get(base+'/api/jobs/'+job.id).then(r=>r.json());
      if(status.phases.inspect.state==='failed') throw new Error(status.phases.inspect.error);
      await wait(150);
    }
    await page.getByLabel('Who is it for?').fill('Small software teams reviewing a bug recording');
    await page.getByLabel('What should this launch achieve?').fill('Find two teams willing to try a real handoff');
    await brief.click();
    await page.getByLabel('Describe one thing your project does today.').fill('Compare a failed try and a clean retry from one recording.');
    await page.getByLabel(/Attach a source/).selectOption({label:'README.md'});
    await page.getByRole('link',{name:'Review pinned file ↗'}).waitFor();
    const link=await page.getByRole('link',{name:'Review pinned file ↗'}).getAttribute('href');
    assert.match(link,/\/blob\/[a-f0-9]{40}\/README\.md$/);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'layout overflow');
    await page.screenshot({path:join(proof,'sudo-proof-'+width+'.png'),fullPage:true});
    await page.getByRole('button',{name:'Create starter drafts →'}).click();
    await page.getByRole('button',{name:'Use this story & prepare my pack →'}).click();
    const editor=page.getByLabel('LinkedIn post',{exact:true});
    await editor.waitFor();
    const post=await editor.inputValue();
    assert(post.includes(link));
    assert(post.includes('Compare a failed try and a clean retry'));
    const revised=post.replace('Compare a failed try and a clean retry','Line up the failed try and the clean retry');
    await editor.fill(revised);
    await page.getByRole('checkbox',{name:/I reviewed the claims/}).check();
    await page.getByRole('button',{name:/Save reviewed edits/}).click();
    await page.getByText(/Reviewed and saved/).waitFor();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'pack layout overflow');
    const downloadEvent=page.waitForEvent('download');
    await page.getByRole('button',{name:'Download text draft ↓'}).click();
    const download=await downloadEvent;
    const target=join(proof,'sudo-launch-draft-'+width+'.md');
    await download.saveAs(target);
    const exported=await readFile(target,'utf8');
    assert(exported.includes('Line up the failed try and the clean retry')&&exported.includes(link));
    await page.reload();
    await page.getByLabel('LinkedIn post',{exact:true}).waitFor();
    assert.equal(await page.getByLabel('LinkedIn post',{exact:true}).inputValue(),revised);
    assert((await readFile(target,'utf8')).includes(link));
    await page.screenshot({path:join(proof,'sudo-pack-'+width+'.png'),fullPage:true});
    assert.deepEqual(errors,[]);
    assert(!calls.some(p=>/\/(analyze|position|research)$/.test(p)));
    console.log('Passed repo → pinned README → editable draft → receipt download', {width, useFixture, link});
    await page.close();
  }
} finally{
  await browser?.close();
  service.kill('SIGTERM');
  await rm(temp,{recursive:true,force:true});
}
