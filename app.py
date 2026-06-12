from flask import Flask, render_template, request, jsonify
import requests
import time

app = Flask(__name__)

# URLs da API Blaze
URL_LOGIN = "https://blaze.bet.br/api/users/me"
URL_MINES_BET = "https://blaze.bet.br/api/singleplayer-originals/originals/games/mines"
URL_MINES_PLAY = "https://blaze.bet.br/api/singleplayer-originals/originals/games/mines/play"
URL_WALLET = "https://blaze.bet.br/api/wallets"
URL_HISTORY = "https://blaze.bet.br/api/singleplayer-originals/originals/games/mines/history"

def get_headers(token):
    """Retorna headers necessarios para requisicoes a API Blaze"""
    return {
        "Authorization": f"Bearer {token}",
        "Cookie": f"ACCESS_TOKEN={token}",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Content-Type": "application/json",
        "Accept": "application/json"
    }

def api_request(url, method="GET", token=None, json_data=None):
    """Faz requisicoes a API Blaze com tratamento de erro"""
    headers = get_headers(token) if token else {}
    try:
        if method == "GET":
            return requests.get(url, headers=headers, timeout=10)
        elif method == "POST":
            return requests.post(url, json=json_data, headers=headers, timeout=10)
    except Exception as e:
        print(f"Erro na requisicao: {e}")
        return None

@app.route('/')
def index():
    """Renderiza a pagina principal"""
    return render_template('index.html')

@app.route('/api/auth', methods=['POST'])
def auth():
    """Autentica usuario com token Bearer"""
    data = request.json
    token = data.get('token')
    
    if not token:
        return jsonify({'error': 'Token nao informado'}), 400
    
    resp = api_request(URL_LOGIN, token=token)
    if resp and resp.status_code == 200:
        user_data = resp.json()
        return jsonify({'success': True, 'user': user_data})
    
    return jsonify({'error': 'Falha na autenticacao'}), 401

@app.route('/api/wallets', methods=['GET'])
def wallets():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    resp = api_request(URL_WALLET, token=token)
    
    if resp and resp.status_code == 200:
        return jsonify(resp.json())
    
    return jsonify({'error': 'Falha ao consultar saldo'}), 500

@app.route('/api/mines/start', methods=['POST'])
def mines_start():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    data = request.json
    
    resp = api_request(URL_MINES_BET, method="POST", token=token, json_data=data)
    
    if resp and resp.status_code in [200, 201, 204]:
        time.sleep(0.5)
        
        # Busca bet_slip_id no histórico
        history_resp = api_request(f"{URL_HISTORY}?limit=1", token=token)
        if history_resp and history_resp.status_code == 200:
            history_data = history_resp.json()
            records = history_data.get('records', [])
            if records:
                bet = records[0]
                bet_id = bet.get('bet_slip_id') or bet.get('betSlipId') or bet.get('id')
                return jsonify({'success': True, 'bet_slip_id': str(bet_id)})
    
    return jsonify({'error': 'Falha ao iniciar jogo'}), 500

@app.route('/api/mines/play', methods=['POST'])
def mines_play():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    data = request.json
    
    resp = api_request(URL_MINES_PLAY, method="POST", token=token, json_data=data)
    
    if resp and resp.status_code in [200, 201, 204]:
        return jsonify({'success': True})
    
    return jsonify({'error': 'Falha na jogada'}), 500

@app.route('/api/mines/status', methods=['GET'])
def mines_status():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    bet_slip_id = request.args.get('bet_slip_id')
    
    resp = api_request(f"{URL_HISTORY}?limit=1", token=token)
    
    if resp and resp.status_code == 200:
        data = resp.json()
        records = data.get('records', [])
        if records:
            bet = records[0]
            current_id = bet.get('bet_slip_id') or bet.get('betSlipId') or bet.get('id')
            status = bet.get('status')
            payload = bet.get('payload', {})
            
            response = {}
            
            # Se perdeu, extrair posições das minas do payload
            if status == 'lost':
                response['status'] = 'perdeu'
                # Tenta extrair as posições das minas de diferentes campos possíveis
                if isinstance(payload, dict):
                    mine_positions = (
                        payload.get('mine_positions') or
                        payload.get('mines') or
                        payload.get('layout') or
                        []
                    )
                    if mine_positions:
                        response['mine_positions'] = mine_positions
            elif status == 'won':
                response['status'] = 'ganhou'
            elif status == 'created':
                response['status'] = 'ativo'
            else:
                response['status'] = 'desconhecido'
            
            if current_id != bet_slip_id:
                response['status'] = 'novo_jogo'
            
            return jsonify(response)
    
    return jsonify({'status': 'desconhecido'})

if __name__ == '__main__':
    app.run(debug=True, port=5000)
