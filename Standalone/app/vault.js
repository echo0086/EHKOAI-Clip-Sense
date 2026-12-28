export const readAccount=async()=>JSON.parse(await window.host('read'))
export const remember=account=>window.host('save',JSON.stringify(account))
export const forget=()=>window.host('forget')
