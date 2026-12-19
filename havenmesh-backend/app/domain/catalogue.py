import re
from app.core.errors import invalid

# Catalogue identifiers and unit values mirror src/domain/catalogue.ts.
CATS={
 "bedding":("Bedding and sleeping","Bedding",False,False,True),"clothing":("Clothing and footwear","Clothing",False,False,True),"winter":("Winter essentials","Winter",False,False,True),"food":("Food and drinking water","Food & water",True,True,True),"hygiene":("Hygiene and personal care","Hygiene",False,False,False),"kitchen":("Kitchen and household essentials","Kitchen",False,False,False),"cleaning":("Cleaning and sanitation","Cleaning",False,False,False),"firstaid":("First aid and health essentials","First aid",True,True,False),"accessibility":("Accessibility equipment","Accessibility",False,False,False),"lighting":("Lighting and electrical essentials","Lighting",False,False,True),"maintenance":("Maintenance and emergency supplies","Maintenance",False,False,False)}
ITEMS={
"bedding":[("Blankets","pieces","REUSABLE_ASSET"),("Mattresses","pieces","REUSABLE_ASSET"),("Pillows","pieces","REUSABLE_ASSET"),("Bedsheets","pieces","REUSABLE_ASSET"),("Sleeping bags","pieces","REUSABLE_ASSET"),("Bedrolls","pieces","REUSABLE_ASSET"),("Sleeping mats","pieces","REUSABLE_ASSET"),("Protective bedding","pieces","CONSUMABLE")],
"clothing":[(x,"pairs" if x in {"Shoes","Sandals","Slippers"} else "pieces","CONSUMABLE") for x in ["Jackets","Sweaters","Coats","Shawls","Trousers","Shirts","Undergarments","Shoes","Sandals","Slippers"]],
"winter":[(x,"pairs" if x in {"Socks","Gloves"} else "sets" if x=="Thermal wear" else "pieces","REUSABLE_ASSET" if x=="Umbrellas" else "CONSUMABLE") for x in ["Socks","Gloves","Scarves","Woollen caps","Thermal wear","Raincoats","Umbrellas"]],
"food":[("Rice","kg","CONSUMABLE"),("Pulses","kg","CONSUMABLE"),("Flour","kg","CONSUMABLE"),("Packaged foods","packs","CONSUMABLE"),("Cooking oil","litres","CONSUMABLE"),("Dry ration kits","kits","CONSUMABLE"),("Approved food kits","kits","CONSUMABLE"),("Bottled water","litres","CONSUMABLE"),("Drinking-water containers","pieces","REUSABLE_ASSET")],
"hygiene":[(x,u,"REUSABLE_ASSET" if x=="Towels" else "CONSUMABLE") for x,u in [("Soap","bars"),("Shampoo","bottles"),("Toothpaste","tubes"),("Toothbrushes","pieces"),("Towels","pieces"),("Sanitary products","packs"),("Diapers","packs"),("Handwash","bottles"),("Toilet paper","rolls"),("Hygiene kits","kits")]],
"kitchen":[(x,u,"REUSABLE_ASSET") for x,u in [("Cooking pots","pieces"),("Pans","pieces"),("Plates","pieces"),("Spoons","pieces"),("Cups","pieces"),("Storage containers","pieces"),("Buckets","pieces"),("Water-storage vessels","pieces"),("Kitchen utensils","sets")]],
"cleaning":[(x,u,"REUSABLE_ASSET" if x in {"Mops","Brooms","Cleaning equipment"} else "CONSUMABLE") for x,u in [("Detergent","kg"),("Disinfectant","litres"),("Mops","pieces"),("Brooms","pieces"),("Garbage bags","rolls"),("Cleaning equipment","pieces"),("Pest-control supplies","packs"),("Sanitation materials","packs")]],
"firstaid":[(x,u,"REUSABLE_ASSET" if x=="Emergency-care equipment" else "CONSUMABLE") for x,u in [("First-aid kits","kits"),("Bandages","rolls"),("Gauze","packs"),("Basic first-aid supplies","packs"),("Emergency-care equipment","pieces")]],
"accessibility":[(x,"units","REUSABLE_ASSET") for x in ["Wheelchairs","Walking aids","Accessibility beds","Mobility assistance equipment","Assistive devices"]],
"lighting":[(x,"pieces" if x=="Batteries" else "units","CONSUMABLE" if x=="Batteries" else "REUSABLE_ASSET") for x in ["Emergency lights","Lanterns","Batteries","Charging equipment","Fans","Basic electrical equipment"]],
"maintenance":[(x,u,"REUSABLE_ASSET" if x=="Repair tools" or x=="Fire-safety equipment" else "CONSUMABLE") for x,u in [("Plumbing materials","packs"),("Repair tools","sets"),("Electrical components","packs"),("Fire-safety equipment","units"),("Emergency preparedness supplies","kits")]]}

def slug(value): return re.sub(r"(^-|-$)","",re.sub(r"[^A-Z0-9]+","-",value.upper()))
def resources():
 out=[]
 for cat,(name,short,*_) in CATS.items():
  for title,unit,tracking in ITEMS[cat]:
   out.append({"resourceId":f"RES-{slug(short)[:4]}-{slug(title)}","category":cat,"subcategory":title,"name":title,"description":f"{title} — {name.lower()}.","unit":unit,"trackingType":tracking,"reusable":tracking=="REUSABLE_ASSET"})
 return out
CATALOGUE=resources(); BY_ID={x["resourceId"]:x for x in CATALOGUE}
def get_resource(resource_id): return BY_ID.get(resource_id)

def validate_lot_attributes(category, attributes):
 if not isinstance(attributes,dict) or any(not isinstance(k,str) or not isinstance(v,str) for k,v in attributes.items()): raise invalid("Resource attributes must be text values.")
 for field in ATTRIBUTES[category]:
  value=attributes.get(field["key"],"").strip()
  if field.get("required") and not value: raise invalid(f"{field['label']} is required for this resource.")
  if value and field.get("options") and value not in field["options"]: raise invalid(f"Choose a valid {field['label'].lower()} value.")

def validate_requirement_attributes(category, attributes):
 if not isinstance(attributes,dict) or any(not isinstance(k,str) or not isinstance(v,str) for k,v in attributes.items()): raise invalid("Required attributes must be text values.")
 known={f["key"] for f in ATTRIBUTES[category]}
 if any(k not in known for k in attributes): raise invalid("Requirements can use only attributes from this resource category.")

ATTRIBUTES={
"bedding":[{"key":"dimensions","label":"Dimensions","type":"text"},{"key":"material","label":"Material","type":"text"},{"key":"thermal","label":"Declared thermal suitability","type":"select","options":["Not declared","Light","Medium","Heavy"],"matchable":True}],
"clothing":[{"key":"size","label":"Size","type":"select","options":["XS","S","M","L","XL","XXL","Kids"],"required":True,"matchable":True},{"key":"ageRange","label":"Intended age range","type":"select","options":["Child","Teen","Adult"],"matchable":True},{"key":"fit","label":"Fitting description","type":"text"},{"key":"season","label":"Season suitability","type":"select","options":["Winter","All-season","Summer"],"matchable":True}],
"winter":[{"key":"size","label":"Size","type":"select","options":["One size","S","M","L","XL","Kids"],"matchable":True},{"key":"material","label":"Material","type":"text"}],
"food":[{"key":"netContent","label":"Weight or volume per unit","type":"text","required":True},{"key":"ingredients","label":"Ingredient declaration","type":"text"},{"key":"allergens","label":"Allergen declaration","type":"text","required":True},{"key":"storage","label":"Storage requirement","type":"select","options":["Ambient","Cool and dry","Refrigerated"]},{"key":"packaging","label":"Packaging condition","type":"select","options":["Sealed","Damaged"],"required":True}],
"hygiene":[{"key":"packSize","label":"Pack size","type":"text"}],"kitchen":[{"key":"material","label":"Material","type":"text"},{"key":"capacity","label":"Capacity or size","type":"text"}],"cleaning":[{"key":"packSize","label":"Pack size","type":"text"},{"key":"hazard","label":"Hazard class","type":"select","options":["None","Irritant","Flammable"]}],"firstaid":[{"key":"contents","label":"Contents","type":"text"}],
"accessibility":[{"key":"model","label":"Asset type or model","type":"text","required":True},{"key":"lastInspection","label":"Last inspection date","type":"date"}],"lighting":[{"key":"power","label":"Power source","type":"select","options":["Battery","Rechargeable","Mains","Solar"],"matchable":True},{"key":"rating","label":"Rating","type":"text"}],"maintenance":[{"key":"specification","label":"Specification","type":"text"}]}
ACCEPTANCE={"bedding":"Clean, dry and free of infestation. Mattresses must meet the destination's condition rule.","clothing":"Washed, wearable, sorted by size. Undergarments accepted new only.","winter":"Clean and wearable. Socks and thermal wear accepted new only.","food":"Sealed packaging, unexpired, with ingredient and allergen declaration.","hygiene":"Unopened and sealed.","kitchen":"Clean, undamaged and safe for food contact where relevant.","cleaning":"Original labelled containers only.","firstaid":"Basic first-aid supplies only. Clinical medicines, controlled substances and professional medical equipment are not accepted as unrestricted donations.","accessibility":"Must pass inspection before it can be allocated.","lighting":"Tested and working; approved charging equipment only.","maintenance":"Approved components only; fire-safety equipment must be in date."}
STORAGE={"bedding":"Dry, raised off the floor.","clothing":"Dry storage, sorted by size.","winter":"Dry storage.","food":"According to the declared storage requirement.","hygiene":"Dry storage.","kitchen":"Dry storage.","cleaning":"Away from food and sleeping areas.","firstaid":"Sealed, in the first-aid point.","accessibility":"Indoor, inspected on a schedule.","lighting":"Dry storage; batteries stored separately.","maintenance":"Locked store."}

def catalogue_response():
 categories=[]
 for ident,(name,short,expiry,batch,winter) in CATS.items():
  categories.append({"id":ident,"name":name,"short":short,"attributes":ATTRIBUTES[ident],"expiryTracked":expiry,"batchTracked":batch,"acceptance":ACCEPTANCE[ident],"storage":STORAGE[ident],"winterRelevant":winter})
 return {"categories":categories,"resources":CATALOGUE}

