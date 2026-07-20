package com.stu.drivermobile.presentation.login

import android.content.Intent
import android.os.Bundle
import android.view.View
import android.view.animation.DecelerateInterpolator
import androidx.activity.viewModels
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.stu.drivermobile.databinding.ActivityLoginBinding
import com.stu.drivermobile.presentation.main.MainActivity
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.launch

@AndroidEntryPoint
class LoginActivity : AppCompatActivity() {

    private lateinit var binding: ActivityLoginBinding
    private val viewModel: LoginViewModel by viewModels()
    private var hasNavigatedToMain = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityLoginBinding.inflate(layoutInflater)
        setContentView(binding.root)

        setupEntranceAnimations()
        observeViewModel()
        setupListeners()
    }

    private fun setupEntranceAnimations() {
        val animatedViews = listOf<View>(
            binding.brandChip,
            binding.tvWelcome,
            binding.tvSubtitle,
            binding.loginCard
        )

        animatedViews.forEachIndexed { index, view ->
            view.alpha = 0f
            view.translationY = 24f
            view.animate()
                .alpha(1f)
                .translationY(0f)
                .setStartDelay(index * 70L)
                .setDuration(420L)
                .setInterpolator(DecelerateInterpolator())
                .start()
        }
    }

    private fun observeViewModel() {
        lifecycleScope.launch {
            viewModel.uiState.collect { state ->
                when (state) {
                    is LoginUiState.Idle -> {}
                    is LoginUiState.Loading -> binding.progressBar.visibility = android.view.View.VISIBLE
                    is LoginUiState.Success -> {
                        binding.progressBar.visibility = android.view.View.GONE
                        if (!hasNavigatedToMain) {
                            hasNavigatedToMain = true
                            navigateToMain()
                        }
                    }
                    is LoginUiState.Error -> {
                        binding.progressBar.visibility = android.view.View.GONE
                        binding.tvErrorMessage.text = state.message
                        binding.tvErrorMessage.visibility = android.view.View.VISIBLE
                    }
                }
            }
        }
    }

    private fun setupListeners() {
        binding.btnLogin.setOnClickListener {
            binding.tvErrorMessage.visibility = android.view.View.GONE
            val email = binding.etEmail.text.toString().trim()
            val password = binding.etPassword.text.toString()
            viewModel.login(email, password)
        }
    }

    private fun navigateToMain() {
        val intent = Intent(this, MainActivity::class.java)
        intent.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
        startActivity(intent)
        finish()
    }
}