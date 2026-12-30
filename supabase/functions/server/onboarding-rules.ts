export function validTemporaryPassword(value:unknown):value is string{
 return typeof value==='string'&&value.length>=16&&value.length<=128&&/[a-z]/.test(value)&&/[A-Z]/.test(value)&&/[0-9]/.test(value)&&/[^A-Za-z0-9\s]/.test(value)&&!/\s/.test(value);
}
