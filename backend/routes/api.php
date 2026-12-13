<?php

use App\Http\Controllers\AccountSettingsController;
use App\Http\Controllers\AttachmentContentController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\HealthController;
use App\Http\Controllers\OAuthController;
use App\Http\Controllers\PasswordResetOtpController;
use App\Http\Controllers\PatientProsthesisController;
use App\Http\Controllers\ShareController;
use App\Http\Controllers\SpecialistNoteController;
use App\Http\Controllers\SpecialistSearchController;
use App\Http\Controllers\SyncController;
use App\Http\Controllers\WalletEntryController;
use App\Models\SpecialistNote;
use App\Models\WalletEntry;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Support\Facades\Route;

Route::get('/health', HealthController::class);

Route::post('/register', [AuthController::class, 'register'])
    ->middleware('throttle:auth')
    ->name('auth.register');

Route::post('/login', [AuthController::class, 'mobileLogin'])
    ->middleware('throttle:auth')
    ->name('auth.mobile-login');

Route::post('/oauth/login', [OAuthController::class, 'login'])
    ->middleware('throttle:auth')
    ->name('auth.oauth-login');

Route::post('/web/login', [AuthController::class, 'webLogin'])
    ->middleware('throttle:auth')
    ->name('auth.web-login');

Route::post('/password-reset/request', [PasswordResetOtpController::class, 'requestCode'])
    ->middleware('throttle:password-reset-request')
    ->name('password-reset.request');
Route::post('/password-reset/verify', [PasswordResetOtpController::class, 'verifyCode'])
    ->middleware('throttle:password-reset-verify')
    ->name('password-reset.verify');
Route::post('/password-reset/confirm', [PasswordResetOtpController::class, 'resetPassword'])
    ->middleware('throttle:password-reset-verify')
    ->name('password-reset.confirm');

Route::middleware('auth:sanctum')->group(function (): void {
    Route::get('/profile', [AuthController::class, 'profile'])->name('auth.profile');
    Route::put('/account/password', [AccountSettingsController::class, 'changePassword'])
        ->middleware('throttle:auth')
        ->name('account.password');
    Route::delete('/account', [AccountSettingsController::class, 'destroy'])
        ->middleware('throttle:auth')
        ->name('account.destroy');
    Route::post('/logout', [AuthController::class, 'mobileLogout'])->name('auth.mobile-logout');
    Route::post('/web/logout', [AuthController::class, 'webLogout'])->name('auth.web-logout');
    Route::get('/wallet-entries', [WalletEntryController::class, 'index'])
        ->can('viewAny', WalletEntry::class)
        ->name('wallet-entries.index');
    Route::post('/wallet-entries', [WalletEntryController::class, 'store'])
        ->can('create', WalletEntry::class)
        ->name('wallet-entries.store');
    Route::get('/specialists/search', SpecialistSearchController::class)
        ->middleware('throttle:specialist-search')
        ->name('specialists.search');
    Route::post('/sync', SyncController::class)
        ->middleware('throttle:sync')
        ->name('sync');
    Route::prefix('/attachments/{attachment}')
        ->whereUuid('attachment')
        ->missing(fn () => throw new AuthorizationException)
        ->name('attachments.content.')
        ->group(function (): void {
            Route::post('/file', [AttachmentContentController::class, 'store'])
                ->withTrashed()
                ->can('upload', 'attachment')
                ->middleware('throttle:attachments')
                ->name('store');
            Route::get('/file', [AttachmentContentController::class, 'show'])
                ->withTrashed()
                ->can('view', 'attachment')
                ->name('show');
        });
    Route::get('/shares', [ShareController::class, 'index'])->name('shares.index');
    Route::post('/shares', [ShareController::class, 'store'])->name('shares.store');
    Route::put('/shares/{specialist}', [ShareController::class, 'update'])
        ->whereUuid('specialist')
        ->name('shares.update');
    Route::delete('/shares/{specialist}', [ShareController::class, 'destroy'])
        ->whereUuid('specialist')
        ->name('shares.destroy');

    // A missing patient or record is refused exactly like a forbidden one, so the
    // responses never reveal which records exist.
    Route::prefix('/patients/{patient}')
        ->whereUuid(['patient', 'prosthesis', 'specialistNote'])
        ->scopeBindings()
        ->missing(fn () => throw new AuthorizationException)
        ->can('viewRecords', 'patient')
        ->name('patients.')
        ->group(function (): void {
            Route::get('/prostheses', [PatientProsthesisController::class, 'index'])
                ->name('prostheses.index');
            Route::get('/prostheses/{prosthesis}', [PatientProsthesisController::class, 'show'])
                ->can('view', 'prosthesis')
                ->name('prostheses.show');
            Route::get('/notes', [SpecialistNoteController::class, 'index'])
                ->name('notes.index');
            Route::post('/notes', [SpecialistNoteController::class, 'store'])
                ->can('create', [SpecialistNote::class, 'patient'])
                ->name('notes.store');
            Route::put('/notes/{specialistNote}', [SpecialistNoteController::class, 'update'])
                ->can('update', 'specialistNote')
                ->name('notes.update');
        });
});
