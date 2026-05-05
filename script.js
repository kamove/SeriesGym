(function() {
    var INITIAL_TIME = 180;

    var timerEl = document.getElementById("timer");
    var resetBtn = document.getElementById("resetBtn");
    var modal = document.getElementById("modal");
    var modalClose = document.getElementById("modalClose");
    var serieBtns = document.querySelectorAll(".serie-btn");

    var timeLeft = INITIAL_TIME;
    var isRunning = false;
    var intervalId = null;

    function formatTime(seconds) {
        var m = String(Math.floor(seconds / 60));
        var s = String(seconds % 60);
        if (m.length < 2) m = "0" + m;
        if (s.length < 2) s = "0" + s;
        return m + ":" + s;
    }

    function render() {
        timerEl.textContent = formatTime(timeLeft);
    }

    function start() {
        if (isRunning || timeLeft <= 0) return;
        isRunning = true;
        timerEl.classList.add("running");
        intervalId = setInterval(function() {
            timeLeft--;
            render();
            if (timeLeft <= 0) {
                stop();
                showModal();
            }
        }, 1000);
    }

    function stop() {
        isRunning = false;
        timerEl.classList.remove("running");
        if (intervalId) {
            clearInterval(intervalId);
            intervalId = null;
        }
    }

    function reset() {
        stop();
        timeLeft = INITIAL_TIME;
        render();
        for (var i = 0; i < serieBtns.length; i++) {
            serieBtns[i].classList.remove("completed");
        }
    }

    function showModal() {
        modal.classList.remove("hidden");
    }

    function hideModal() {
        modal.classList.add("hidden");
    }

    function handleTimerClick() {
        if (isRunning) {
            stop();
        } else {
            start();
        }
    }

    function handleSerieClick() {
        this.classList.add("completed");
        timeLeft = INITIAL_TIME;
        render();
        if (!isRunning) {
            start();
        }
    }

    timerEl.addEventListener("click", handleTimerClick);
    resetBtn.addEventListener("click", reset);
    modalClose.addEventListener("click", hideModal);
    modal.addEventListener("click", function(e) {
        if (e.target === modal) hideModal();
    });
    for (var i = 0; i < serieBtns.length; i++) {
        serieBtns[i].addEventListener("click", handleSerieClick);
    }

    render();
})();
