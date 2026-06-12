let gameState = {
    token: null,
    currentBetSlipId: null,
    gameActive: false,
    tilesRevealed: 0,
    revealedTiles: new Set(),
    currentAmount: 0,
    tiles: []
};

const API_BASE = window.location.origin;
const POLLING_INTERVAL = 500;

function authenticate() {
    const token = document.getElementById('token').value.trim();
    
    if (!token) {
        showAuthMsg('Token nao pode estar vazio', 'error');
        return;
    }

    fetch(API_BASE + '/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token })
    })
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            gameState.token = token;
            document.getElementById('authSection').style.display = 'none';
            document.getElementById('gameSection').classList.add('active');
            showAuthMsg('Conectado com sucesso!', 'success');
            
            setTimeout(() => {
                loadBalance();
                initializeGame();
            }, 500);
        } else {
            showAuthMsg(data.error || 'Falha na autenticacao', 'error');
        }
    })
    .catch(error => {
        showAuthMsg('Erro na conexao: ' + error.message, 'error');
    });
}

function showAuthMsg(msg, type) {
    const msgEl = document.getElementById('authMsg');
    msgEl.textContent = msg;
    msgEl.className = 'msg show ' + type;
    if (type === 'success') {
        setTimeout(() => msgEl.classList.remove('show'), 3000);
    }
}

function loadBalance() {
    fetch(API_BASE + '/api/wallets', {
        headers: { 'Authorization': 'Bearer ' + gameState.token }
    })
    .then(response => response.json())
    .then(data => {
        const balance = data.balance || (data.wallets && data.wallets[0] ? data.wallets[0].balance : 0);
        document.getElementById('balance').textContent = 'R$ ' + (balance / 100).toFixed(2);
    })
    .catch(error => {
        console.error('Erro ao carregar saldo:', error);
    });
}

function initializeGame() {
    createGrid();
    document.getElementById('newGameBtn').style.display = 'none';
    document.getElementById('playBtn').disabled = false;
    document.getElementById('cashoutBtn').disabled = true;
    document.getElementById('gameStatus').classList.remove('show');
}

function createGrid() {
    const grid = document.getElementById('grid');
    grid.innerHTML = '';
    gameState.tiles = [];

    for (let i = 0; i < 25; i++) {
        const tile = document.createElement('button');
        tile.className = 'tile';
        tile.dataset.index = i;
        tile.onclick = function() { selectTile(i); };
        grid.appendChild(tile);
        gameState.tiles.push(tile);
    }
}

function startGame() {
    const amount = parseFloat(document.getElementById('amount').value);
    const mines = parseInt(document.getElementById('mines').value);

    if (!amount || amount <= 0) {
        alert('Digite uma quantidade valida');
        return;
    }

    gameState.gameActive = true;
    gameState.currentAmount = amount;
    gameState.tilesRevealed = 0;
    gameState.revealedTiles.clear();
    document.getElementById('playBtn').disabled = true;
    document.getElementById('cashoutBtn').disabled = false;

    resetGridUI();

    fetch(API_BASE + '/api/mines/start', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + gameState.token
        },
        body: JSON.stringify({
            amount_cents: Math.round(amount * 100),
            num_mines: mines
        })
    })
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            gameState.currentBetSlipId = data.bet_slip_id;
        } else {
            alert('Erro ao iniciar jogo: ' + (data.error || 'desconhecido'));
            gameState.gameActive = false;
            document.getElementById('playBtn').disabled = false;
            document.getElementById('cashoutBtn').disabled = true;
        }
    })
    .catch(error => {
        alert('Erro: ' + error.message);
        gameState.gameActive = false;
        document.getElementById('playBtn').disabled = false;
        document.getElementById('cashoutBtn').disabled = true;
    });
}

function selectTile(index) {
    if (!gameState.gameActive || gameState.revealedTiles.has(index)) {
        return;
    }

    gameState.revealedTiles.add(index);
    gameState.tilesRevealed++;

    fetch(API_BASE + '/api/mines/play', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + gameState.token
        },
        body: JSON.stringify({
            bet_slip_id: gameState.currentBetSlipId,
            index: index
        })
    })
    .then(response => {
        if (response.ok) {
            pollGameStatus();
        } else {
            alert('Erro ao fazer a jogada');
        }
    })
    .catch(error => {
        alert('Erro: ' + error.message);
    });
}

function pollGameStatus() {
    setTimeout(() => {
        fetch(
            API_BASE + '/api/mines/status?bet_slip_id=' + gameState.currentBetSlipId,
            {
                headers: { 'Authorization': 'Bearer ' + gameState.token }
            }
        )
        .then(response => response.json())
        .then(data => {
            if (data.status === 'ganhou') {
                showGameResult('VITORIA! Parabens!', 'win');
                gameState.gameActive = false;
                disableAllTiles();
                loadBalance();
            } else if (data.status === 'perdeu') {
                // BUG FIX: Revelar TODAS as minas, nao apenas a clicada
                if (data.mine_positions && Array.isArray(data.mine_positions)) {
                    data.mine_positions.forEach(function(pos) {
                        if (gameState.tiles[pos]) {
                            gameState.tiles[pos].classList.add('mine');
                            gameState.tiles[pos].textContent = 'X';
                        }
                    });
                }
                
                showGameResult('DERROTA! Game Over', 'loss');
                gameState.gameActive = false;
                disableAllTiles();
                loadBalance();
            } else if (data.status === 'ativo') {
                const lastIndex = Array.from(gameState.revealedTiles).pop();
                if (lastIndex !== undefined && gameState.tiles[lastIndex]) {
                    gameState.tiles[lastIndex].classList.add('gem');
                    gameState.tiles[lastIndex].textContent = String.fromCharCode(9830);
                    gameState.tiles[lastIndex].classList.add('revealed');
                }
            }
        })
        .catch(error => {
            console.error('Erro ao verificar status:', error);
        });
    }, POLLING_INTERVAL);
}

function cashout() {
    if (!gameState.gameActive) {
        alert('Nenhum jogo ativo');
        return;
    }

    fetch(API_BASE + '/api/mines/play', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + gameState.token
        },
        body: JSON.stringify({
            bet_slip_id: gameState.currentBetSlipId,
            index: -1,
            action: 'cashout'
        })
    })
    .then(response => {
        if (response.ok) {
            showGameResult('Ganhos sacados com sucesso!', 'win');
            gameState.gameActive = false;
            disableAllTiles();
            loadBalance();
        } else {
            alert('Erro ao sacar ganhos');
        }
    })
    .catch(error => {
        alert('Erro: ' + error.message);
    });
}

function showGameResult(message, type) {
    const statusEl = document.getElementById('gameStatus');
    statusEl.textContent = message;
    statusEl.className = 'game-status show ' + type;
    document.getElementById('playBtn').disabled = false;
    document.getElementById('cashoutBtn').disabled = true;
    document.getElementById('newGameBtn').style.display = 'block';
}

function disableAllTiles() {
    gameState.tiles.forEach(function(tile) {
        tile.disabled = true;
    });
}

function resetGridUI() {
    gameState.tiles.forEach(function(tile) {
        tile.disabled = false;
        tile.classList.remove('gem', 'mine', 'revealed');
        tile.textContent = '';
    });
}

function resetGame() {
    gameState = {
        token: gameState.token,
        currentBetSlipId: null,
        gameActive: false,
        tilesRevealed: 0,
        revealedTiles: new Set(),
        currentAmount: 0,
        tiles: gameState.tiles
    };

    resetGridUI();
    document.getElementById('newGameBtn').style.display = 'none';
    document.getElementById('gameStatus').classList.remove('show');
    document.getElementById('playBtn').disabled = false;
    document.getElementById('cashoutBtn').disabled = true;
}

function setAmount(multiplier) {
    const balance = parseFloat(document.getElementById('balance').textContent.replace('R$ ', '')) || 0;
    const newAmount = balance * multiplier;
    document.getElementById('amount').value = newAmount.toFixed(2);
    updatePotentialWin();
}

function doubleAmount() {
    const current = parseFloat(document.getElementById('amount').value) || 0;
    document.getElementById('amount').value = (current * 2).toFixed(2);
    updatePotentialWin();
}

function updatePotentialWin() {
    const amount = parseFloat(document.getElementById('amount').value) || 0;
    const mines = parseInt(document.getElementById('mines').value);
    
    const multiplier = 1 + (mines / 10);
    const potential = amount * multiplier;
    
    document.getElementById('potentialWin').textContent = 'R$ ' + potential.toFixed(2);
}

document.getElementById('amount').addEventListener('input', updatePotentialWin);
