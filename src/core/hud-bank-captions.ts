import catalogue from "../../resources/catalogue/hud-bank-captions.json"

export const hudScreen=catalogue.screen.id
export const hudBankFontSize=catalogue.fontSize
export const hudBankFit=catalogue.bankFit
export const hudBankSlant=catalogue.slant
export const hudBankOwners=Object.entries(catalogue.owners)

export function hudBankOwner(id:string) {
  if (Object.hasOwn(catalogue.owners,id)) return catalogue.owners[id as keyof typeof catalogue.owners]
}

export function hudBankScale(owner:NonNullable<ReturnType<typeof hudBankOwner>>,language:string) {
  const narrower:Readonly<Record<string,number>>=owner.narrower
  return {x:owner.scaleX*(narrower[language]??1),y:owner.scaleY}
}
