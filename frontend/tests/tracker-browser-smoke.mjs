// Local production build + isolated Chromium profile, synthetic API only.
// node tests/tracker-browser-smoke.mjs tests/tracker-marks.js [rounds=1] [sizes=25,10,50,100] [warmReturns=rounds] [versionEvents=0]
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFile, mkdtemp, appendFile, writeFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, dirname, resolve, extname } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import WebSocket from 'next/dist/compiled/ws/index.js'

const helper = await readFile(process.argv[2] || new URL('./tracker-marks.js', import.meta.url), 'utf8')
const rounds = Number(process.argv[3] || 1)
const sizes = (process.argv[4] || '25,10,50,100').split(',').map(Number)
const returns = Number(process.argv[5] || rounds)
const versionEvents=Number(process.argv[6] || 0)
if (![rounds,returns].every(n=>Number.isInteger(n)&&n>=1) || sizes.some(size => ![10,25,50,100].includes(size)) ||
    !Number.isInteger(versionEvents) || versionEvents<0 || versionEvents>1000) throw Error('Invalid dimensions')
const artifacts = await mkdtemp(join(tmpdir(), 'rapot-t8-'))
const output = join(artifacts, 'raw.jsonl')
console.log('Synthetic observations:', output)
let version = 0
let trackerCalls = 0
const fixtureId = ()=>'v'+String(version).padStart(5,'0')
const symbols = market => Array.from({length: 120}, (_, i) => 'TEST' + String(i).padStart(3,'0') + (market === 'Kripto' ? 'USDT' : ''))
function fixture(path, body) {
    if (path === '/api/health') return {status:'healthy',database:'connected',realtime:'running'}
    if (path === '/api/auth/session') return {authenticated:true, expires_in:3600, user:{username:'fixture',is_admin:true,disabled:false}}
    if (path === '/api/auth/ws-ticket') return {ticket:'synthetic',expires_in:30}
    if (path === '/api/symbols/bist' || path === '/api/symbols/crypto') return {count:120, symbols:symbols(path.endsWith('crypto')?'Kripto':'BIST')}
    if (path === '/api/advanced-alarms/watchlists') return {watchlists:[]}
    if (path === '/api/market/indices') return []
    if (path === '/api/market/screener') {
        const {market,page,limit} = body
        const observed_at = Date.now()/1000
        return {market,page,limit,observed_at,universe:120,candidates:120,matched:120,coverage:{price:120},
            pages:Math.ceil(120/limit),snapshot_id:'fixture-screen',snapshot_age:0,
            rows:symbols(market).slice(0,limit).map((symbol,i)=>({symbol,values:{
                price:{value:100+i,source:'synthetic',as_of:observed_at,kind:'closed'}
            }}))}
    }
    if (path === '/api/market/rsi-tracker') {
        trackerCalls++
        const {market,mode,selection:{size},periods} = body
        const observed = Math.floor(Date.now()/1000)
        const source = market === 'BIST' ? 'bist_archive' : 'binance_spot'
        const selected = symbols(market).slice(0,size)
        const rows = Object.fromEntries(selected.map((symbol,index) => [symbol,{
            price:100+index+version%50, source_time:market === 'BIST' ? observed-900 : observed, change_pct:1.25,
            last_price:{value:100+index+version%50,source_time:market==='BIST'?observed-900:observed,received_at:observed,source,kind:'closed'},
            cells:Object.fromEntries(periods.map((period,p) => {
                const active = mode === 'developing' && market === 'Kripto' && index < 25
                const delayed = mode === 'developing' && market === 'BIST' && p >= 5
                const value = 40 + p/2
                return [period,{status:active?'ready':'candle',value:active?value:null,bar_time:observed-3600,
                    last:{value,source:delayed?'bist_delayed':source,kind:delayed?'candle':'closed',current:true,
                        bar_time:observed-3600,bar_end:market==='BIST'?observed-900:observed,received_at:observed}}]
            }))}]))
        return {source,mode,length:14,rows,observed_at:observed,snapshot_id:fixtureId(),snapshot_age:0,archive_current:true,
            archive_date:market==='BIST'?new Date().toISOString().slice(0,10):undefined,
            selection:{total:120,matched:120,candidates:120,evaluated:120,pages:Math.ceil(120/size),page:0,symbols:selected}}
    }
    return null
}
// Serve an allowlist of build artifacts directly. Never use Next's API proxy.
const page = await readFile('.next/server/app/scanner.html')
const types = {'.css':'text/css','.js':'application/javascript','.woff2':'font/woff2','.woff':'font/woff'}
const server = createServer(async (request,response)=>{
    const path = new URL(request.url,'http://localhost').pathname
    response.setHeader('Content-Security-Policy',"connect-src 'self' ws://127.0.0.1:*; img-src 'self' data:; font-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'")
    try {
        if (path==='/scanner') {
            response.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'})
            return response.end(page)
        }
        if (/^\/_next\/static\/[\w./~-]+$/.test(path) && types[extname(path)]) {
            const content=await readFile(join('.next',path.slice('/_next/'.length)))
            response.writeHead(200,{'Content-Type':types[extname(path)],'Cache-Control':'public,max-age=3600,immutable'})
            return response.end(content)
        }
        if (!path.startsWith('/api/')) return response.writeHead(404).end()
        let body = ''
        for await (const piece of request) body += piece
        const result = fixture(path, body ? JSON.parse(body) : {})
        response.writeHead(result ? 200 : 404, {'Content-Type':'application/json', 'Cache-Control':'no-store'})
        response.end(JSON.stringify(result || {}))
    } catch (error) {
        if (request.aborted) return
        response.writeHead(500).end()
        console.error(error)
    }
})
const tickers = new WebSocket.Server({server,path:'/api/realtime/ws/ticker'})
tickers.on('connection',socket=>{
    socket.on('error',()=>socket.terminate())
    socket.on('message',packet=>{
        const message=JSON.parse(packet)
        if (message.type==='auth'&&message.token==='synthetic') {
            socket.authenticated=true
            socket.send(JSON.stringify({type:'authenticated'}))
        } else if (socket.authenticated) socket.send(JSON.stringify({id:message.id,result:null}))
    })
})
server.listen(0, '127.0.0.1')
await once(server,'listening')
const origin = 'http://127.0.0.1:' + server.address().port
const profile = await mkdtemp(join(artifacts, 'profile-'))
const exe = process.env.CHROMIUM_PATH || join(process.env.ProgramFiles, 'Google/Chrome/Application/chrome.exe')
const browser = spawn(exe,['--headless=new','--incognito','--no-first-run','--no-default-browser-check',
    '--disable-background-networking','--disable-sync','--disable-extensions','--disable-component-update','--no-proxy-server',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],
    {windowsHide:true,stdio:'ignore'})
let socket
let seq = 0
const pending = new Map()
function call(method,params={}) {
    return new Promise((resolve,reject)=>{
        const id = ++seq
        const timer = setTimeout(()=>{pending.delete(id); reject(Error('Timeout '+method))},15000)
        pending.set(id,{resolve,reject,timer})
        socket.send(JSON.stringify({id,method,params}))
    })
}
async function run(expression) {
    const {result, exceptionDetails} = await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description || exceptionDetails.text)
    return result.value
}
const test = async (market,mode,size,width,phase) => {
    const getMark = name => performance.getEntriesByName('rapot.rsi.'+name,'mark').at(-1)
    const previous = getMark('scope')?.startTime
    const stamp = performance.now()
    let clicked
    const waitFor = async fn => {
        while (!fn()) {
            if (performance.now()-stamp > 7500) throw Error('Tracker timeout: ' + document.body.innerText.slice(0,800))
            await new Promise(resolve=>requestAnimationFrame(resolve))
        }
    }
    if (phase === 'return') {
        const button = text => Array.from(document.querySelectorAll('button')).find(b=>b.innerText===text)
        button('Tam evren taraması').click()
        await waitFor(()=>button('RSI takipçisi')?.getAttribute('aria-pressed')==='false')
        clicked = performance.now()
        button('RSI takipçisi').click()
    }
    await waitFor(()=>getMark('first-usable-table') && (phase==='navigation'||getMark('scope')?.startTime>previous) &&
        getMark('coverage')?.detail.total===size*16 && document.querySelector('[aria-label="RSI hesap türü"]')?.value===mode)
    await new Promise(resolve=>requestAnimationFrame(resolve))
    if (document.documentElement.scrollWidth>innerWidth+1 || !document.body.innerText.includes(market==='Kripto'?'TEST000USDT':'TEST000') ||
        getMark('coverage')?.detail.numeric !== size * 16 || innerWidth !== width) {
        throw Error('Layout or row error '+JSON.stringify({width:document.documentElement.scrollWidth,innerWidth,market,size,mode}))
    }
    const cohort=width+'-'+size+'-synthetic'
    const clickDelay=clicked ? performance.now()-clicked : null
    // A cached row may be visible before the refresh completes. Keep both marks.
    await waitFor(()=>getMark('first-response'))
    const rows = await rapotOlc(market,mode,phase,cohort,500)
    if (!clicked) return rows
    return rows+'\n'+JSON.stringify({market,mode,phase,cohort,metric:'return_click_to_usable_frame_ms',value:clickDelay})
}
// Include delivery, query, render and the frame after the DOM update in one process clock.
async function checkUpdates(width,size,mode) {
    await sleep(300)
    const prices = []
    for (let i=0;i<versionEvents;i++) {
        const client=[...tickers.clients].find(c=>c.authenticated && c.readyState===WebSocket.OPEN)
        if (!client) throw Error('No authenticated synthetic ticker client')
        const calls=trackerCalls
        const start=performance.now()
        client.send(JSON.stringify({type:'market_version',market:'BIST',version:++version}))
        const id=fixtureId()
        await run(`(async()=>{
            const nextFrame=()=>new Promise(r=>requestAnimationFrame(r))
            const start=performance.now()
            while (!document.body.innerText.includes('sürüm ${id}') ||
                document.querySelector('tbody tr td span')?.innerText!=='${100+version%50}') {
                if (performance.now()-start>5000) throw Error('No tracker redraw for ${id}')
                await nextFrame()
            }
            await nextFrame()
        })()`)
        const value=performance.now()-start
        if (trackerCalls!==calls+1) throw Error('Expected one tracker fetch per version, saw '+(trackerCalls-calls))
        prices.push(value)
        await appendFile(output, JSON.stringify({market:'BIST',mode,phase:'update',cohort:width+'-'+size+'-synthetic',
            run_id:i,metric:'ws_version_to_redraw_ms',value})+'\n')
    }
    console.log(width,size,'BIST',mode,'updates',prices.length,'max',Math.max(...prices).toFixed(1),'ms')
}
async function main(){
    let port
    for(let i=0;i<80 && !port;i++){
        try { port=Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]) } catch { await sleep(100) }
    }
    if (!port) throw Error('No isolated Chromium process')
    const tabs = await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()
    socket = new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl)
    await once(socket,'open')
    let loaded
    socket.on('message',payload=>{
        const event=JSON.parse(payload)
        const request=pending.get(event.id)
        if (request) {
            pending.delete(event.id)
            clearTimeout(request.timer)
            if (event.error) request.reject(Error(event.error.message))
            else request.resolve(event.result)
        }
        if(event.method==='Runtime.exceptionThrown') console.warn(event.params.exceptionDetails.exception?.description)
        if(event.method==='Page.loadEventFired') loaded?.()
    })
    await call('Page.enable')
    await call('Network.enable')
    await call('Network.setBlockedURLs',{urls:['https://*','wss://*']})
    await call('Runtime.enable')
    await call('Page.addScriptToEvaluateOnNewDocument',{source:helper})
    for(const size of sizes) for(const width of [1366,390]) {
        await call('Emulation.setDeviceMetricsOverride',{width,height:width===390?844:768,deviceScaleFactor:1,mobile:width===390})
        for(const market of ['BIST','Kripto']) for(const mode of ['closed','developing']) {
            const elapsed={navigation:[],return:[]}
            let warm = 0
            for(let i=0;i<rounds;i++){
                const url = origin+'/scanner?market='+market+'&mode='+mode+'&size='+size+'&sample='+i
                const pageReady = new Promise((resolve, reject)=>{
                    const timeout=setTimeout(()=>reject(Error('No document load')),15000)
                    loaded=()=>{ clearTimeout(timeout); resolve() }
                })
                await call('Page.navigate',{url})
                await pageReady
                loaded=null
                const warmTarget=Math.floor((i+1)*returns/rounds)
                for (const phase of ['navigation', ...Array(warmTarget-warm).fill('return')]) {
                    const runId=phase==='navigation'?i:warm++
                    const args=[market,mode,size,width,phase]
                    const rows=await run('('+test.toString()+')(...'+JSON.stringify(args)+')')
                    const measurements=rows.split('\n').map(row=>({...JSON.parse(row),run_id:runId,navigation_id:i}))
                    const value=measurements.find(m=>m.metric==='first-usable-table_ms').value
                    if (!Number.isFinite(value)) throw Error('Missing value '+args)
                    elapsed[phase].push(value)
                    await appendFile(output,measurements.map(m=>JSON.stringify(m)).join('\n')+'\n')
                    if (i===0 && phase==='navigation' && size===25) {
                        const image=await call('Page.captureScreenshot',{format:'png'})
                        await writeFile(join(artifacts,[width,size,market,mode].join('-')+'.png'),Buffer.from(image.data,'base64'))
                        if (width===390) {
                            await run(`(async()=>{
                                const row=document.querySelector('tbody tr')
                                row.scrollIntoView({block:'center',behavior:'instant'})
                                await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
                                const area=row.getBoundingClientRect()
                                if (area.top<0 || area.bottom>innerHeight) throw Error('Table inaccessible')
                            })()`)
                            const table=await call('Page.captureScreenshot',{format:'png'})
                            await writeFile(join(artifacts,[width,size,market,mode,'rows'].join('-')+'.png'),Buffer.from(table.data,'base64'))
                            await run("document.querySelector('main')?.scrollTo({top:0,behavior:'instant'}); window.scrollTo({top:0,behavior:'instant'})")
                        }
                    }
                }
            }
            if (market==='BIST' && versionEvents) await checkUpdates(width,size,mode)
            for (const [phase,values] of Object.entries(elapsed)) {
                values.sort((a,b)=>a-b)
                console.log(width,size,market,mode,phase,values.length,'observations',values[0].toFixed(1),values.at(-1).toFixed(1),'ms',
                    values.length>=200?'p95 = '+values[Math.ceil(values.length*.95)-1].toFixed(1)+' ms':'')
            }
        }
    }
}
try {
    await main()
} finally {
    socket?.close()
    browser.kill()
    for (const connection of tickers.clients) connection.terminate()
    tickers.close()
    server.close()
    server.closeAllConnections()
    if(dirname(resolve(profile))===resolve(artifacts)) await rm(profile,{recursive:true,force:true,maxRetries:4,retryDelay:250})
}
