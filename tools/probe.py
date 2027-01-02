import json,time,urllib.parse,urllib.request
UA={"User-Agent":"roadward-build-places/1.0 (https://github.com/jammicha/roadward)"}
P="""PREFIX osmkey: <https://www.openstreetmap.org/wiki/Key:>
PREFIX osmrel: <https://www.openstreetmap.org/relation/>
PREFIX ogc: <http://www.opengis.net/rdf#>
PREFIX geo: <http://www.opengis.net/ont/geosparql#>
PREFIX osm2rdf: <https://osm2rdf.cs.uni-freiburg.de/rdf#>
PREFIX wd: <http://www.wikidata.org/entity/>
"""
def ask(name,url,q):
    t=time.time()
    try:
        r=urllib.request.Request(url,urllib.parse.urlencode({"query":P+q}).encode(),{**UA,"Accept":"application/sparql-results+json"})
        b=json.load(urllib.request.urlopen(r,timeout=100))["results"]["bindings"]
        print("OK",name,url,len(b),round(time.time()-t,1)); print([{k:v["value"][:120] for k,v in x.items()} for x in b[:3]])
    except Exception as e:
        print("FAIL",name,url,e,getattr(e,"read",lambda:b"")()[:600])
for base in ["https://qlever.cs.uni-freiburg.de/api/osm-planet","https://qlever.dev/api/osm-planet"]:
    ask("any",base,"SELECT ?k (COUNT(*) AS ?n) WHERE { ?o osmkey:tourism ?k } GROUP BY ?k ORDER BY DESC(?n) LIMIT 30")
    ask("preds",base,"SELECT ?p ?v WHERE { ?o osmkey:wikidata ?w ; osmkey:tourism \"aquarium\" ; ?p ?v } LIMIT 120")
    ask("us",base,"SELECT ?o ?name ?h ?c WHERE { osmrel:148838 ogc:sfContains ?o . ?o osmkey:tourism \"museum\" ; osmkey:name ?name ; geo:hasCentroid/geo:asWKT ?c . OPTIONAL { ?o osmkey:opening_hours ?h } }")
for u in ["https://overpass-api.de/api/interpreter","https://overpass.private.coffee/api/interpreter","https://maps.mail.ru/osm/tools/overpass/api/interpreter"]:
    t=time.time()
    try:
        r=urllib.request.Request(u,urllib.parse.urlencode({"data":'[out:json][timeout:60];nwr[tourism=museum][name](36,-96.2,36.3,-95.7);out center tags;'}).encode(),UA)
        d=json.load(urllib.request.urlopen(r,timeout=90)); print("OK",u,len(d["elements"]),round(time.time()-t,1),d["elements"][:1])
    except Exception as e: print("FAIL",u,e)
