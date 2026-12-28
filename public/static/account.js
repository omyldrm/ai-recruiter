// Verstuurt elk formulier met data-api naar de server.
//   data-next:    pagina die daarna opent
//   data-confirm: vraag die je eerst moet bevestigen
document.querySelectorAll("form[data-api]").forEach(form => {
  form.onsubmit = async e => {
    e.preventDefault();
    const { api, next, confirm: question } = form.dataset;
    if (question && !confirm(question)) return;
    const button = form.querySelector("button"), message = form.querySelector(".message");
    button.disabled = true;
    try {
      await post(api, Object.fromEntries(new FormData(form)));
      location.href = next;
    } catch (error) {
      message.textContent = error.message;
      button.disabled = false;
    }
  };
});
