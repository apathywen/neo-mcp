from pathlib import Path
from urllib.parse import urlparse,parse_qs
import tempfile,os,subprocess,re,selectors,time
with tempfile.TemporaryDirectory(prefix='neo-cli-') as d:
 p=Path(d)
 (p/'config.toml').write_text('mcp_oauth_credentials_store = "file"\n[mcp_servers.neo_test]\nurl = "https://connect.ettune.io/mcp"\n')
 cli='/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex'
 child=subprocess.Popen([cli,'mcp','login','neo_test','--no-browser'],env=dict(os.environ,HOME=d,CODEX_HOME=d),stdout=subprocess.PIPE,stderr=subprocess.STDOUT,stdin=subprocess.PIPE)
 try:
  ready=selectors.DefaultSelector()
  ready.register(child.stdout,selectors.EVENT_READ)
  until=time.time()+30
  out=''
  while time.time()<until and ready.select(8):
   block=os.read(child.stdout.fileno(),8192)
   if not block:break
   out+=block.decode(errors='ignore')
   match=re.search(r'https://connect\.ettune\.io/authorize\?[^\s]+',out)
   if match:
    params=parse_qs(urlparse(match.group(0)).query)
    print('Codex CLI discovered OAuth',params.get('code_challenge_method'),params.get('scope'),urlparse(params['redirect_uri'][0]).hostname)
    import urllib.request
    class NoRedirect(urllib.request.HTTPRedirectHandler):
     def redirect_request(self,*args):return None
    try: urllib.request.build_opener(NoRedirect).open(match.group(0),timeout=8)
    except urllib.error.HTTPError as e:
     print('Consent redirect',e.code,e.headers.get('Location','').startswith('https://connect.ettune.io/#oauth-'))
    break
  else:
   print(re.sub(r'https?://\S+|[A-Za-z0-9_-]{18,}','[redacted]',out)[:350])
 finally:
  child.terminate()
  child.wait(timeout=5)
