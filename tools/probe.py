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
B="https://qlever.dev/api/osm-planet"
def raw(name,q):
    t=time.time()
    try:
        r=urllib.request.Request(B,urllib.parse.urlencode({"query":P+q}).encode(),{**UA,"Accept":"application/sparql-results+json"})
        b=json.load(urllib.request.urlopen(r,timeout=100))["results"]["bindings"]
        print("OK",name,len(b),round(time.time()-t,1)); return b
    except Exception as e: print("FAIL",name,e,getattr(e,"read",lambda:b"")()[:500]); return []
for x in raw("one","SELECT ?o ?p ?v WHERE { ?o osmkey:name \"Blue Whale of Catoosa\" ; ?p ?v } LIMIT 80"): print("  ",x["o"]["value"][-22:],x["p"]["value"][-60:],"=",x["v"]["value"][:90])
for n,q in {
 "contains1":"SELECT (COUNT(*) AS ?n) WHERE { osmrel:148838 ogc:sfContains ?o . ?o osmkey:tourism \"museum\" }",
 "contains2":"SELECT (COUNT(*) AS ?n) WHERE { osmrel:148838 <http://www.opengis.net/rdf#sfContains> ?o }",
 "contains3":"SELECT ?p (COUNT(*) AS ?n) WHERE { osmrel:148838 ?p ?o } GROUP BY ?p ORDER BY DESC(?n) LIMIT 15",
 "within":"SELECT ?r ?p WHERE { ?o osmkey:name \"Blue Whale of Catoosa\" . ?r ?p ?o } LIMIT 20",
 "cent":"SELECT ?o ?c WHERE { ?o osmkey:tourism \"aquarium\" ; geo:hasCentroid/geo:asWKT ?c } LIMIT 3",
 "museums":"SELECT ?o ?name ?c ?h WHERE { ?o osmkey:tourism \"museum\" ; osmkey:name ?name ; geo:hasCentroid/geo:asWKT ?c . OPTIONAL { ?o osmkey:opening_hours ?h } }",
}.items():
    for x in raw(n,q)[:15]: print("  ",{k:v["value"][:110] for k,v in x.items()})
