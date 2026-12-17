try{const p=JSON.parse(localStorage.getItem("krutez-prefs"))||{};document.documentElement.dataset.look=p.look||"ash";document.documentElement.dataset.size=p.size||"normal"}catch{}
