// If WebKit restores a frozen page, reload so a decrypted report cannot return
// from memory. Registered before the module. Used by the home-screen app too.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});
