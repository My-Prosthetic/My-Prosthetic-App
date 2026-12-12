<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\WebRegistrationController;
use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return view('welcome');
});

Route::prefix('api/web')->group(function (): void {
    Route::post('/register', WebRegistrationController::class)->middleware('throttle:auth')->name('auth.web-register');
    Route::post('/login', [AuthController::class, 'webLogin'])->middleware('throttle:auth')->name('auth.web-login');
    Route::post('/logout', [AuthController::class, 'webLogout'])->middleware('auth:sanctum')->name('auth.web-logout');
});
