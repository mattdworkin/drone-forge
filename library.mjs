import {createLibrary,defineComponent,createParser} from "@openuidev/lang-core";
import {z} from "zod/v4";
import design from "./design.js";

export const library=createLibrary({
  components:design.names.map(name=>defineComponent({
    name, description:design.descriptions[name], props:z.object({}),
    component:views=>views[name]()
  }))
});
const parser=createParser(library.toJSONSchema());
export function parse(line){
  const expected=design.allowed(line);
  if(!expected) throw Error("Unknown design instruction");
  const {root,meta}=parser.parse(line);
  if(!root || root.typeName!==expected || root.partial || meta.errors.length ||
     meta.unresolved.length || Object.keys(root.props).length) throw Error("Invalid card");
  return root.typeName;
}
