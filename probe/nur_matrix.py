import os,re
os.remove('server/timeline.go'); os.remove('server/migrations/1799000000_timeline.go')
p='server/tools.go'; s=open(p).read()
s=s.replace('[]projectTool{matrixTool, timelineTool}','[]projectTool{matrixTool}')
s=re.sub(r'\t\tpost\("(timelines|tasks)/.*\n','',s)
s=s.replace('	timelineTool = projectTool{"timelines", "periods", "timeline", "periods", "starts_on"}\n','')
s=s.replace('BindFunc(protectSuccessor)\n	app.OnRecordUpdateExecute("periods").BindFunc(protectSuccessor)','BindFunc(protectSuccessor)')
open(p,'w').write(s)
